"""Offline-first operator CLI for txtsite 1.0.0."""
import argparse, hashlib, http.client, ipaddress, json, os, re
import shutil, socket, sqlite3, time, unicodedata
from urllib.parse import urlencode
from contextlib import closing

HOST = 'openlibrary.org'
LIMIT = 8 * 1024 * 1024
SCHEMA = """
CREATE TABLE IF NOT EXISTS crawl_sources(name TEXT PRIMARY KEY, next_at INTEGER DEFAULT 0);
INSERT OR IGNORE INTO crawl_sources(name) VALUES('openlibrary'),('local');
CREATE TABLE IF NOT EXISTS crawl_jobs(id INTEGER PRIMARY KEY, query TEXT, state TEXT DEFAULT 'queued', lease INTEGER DEFAULT 0, attempts INTEGER DEFAULT 0, error TEXT);
CREATE INDEX IF NOT EXISTS crawl_pending ON crawl_jobs(state,lease,id);
CREATE TABLE IF NOT EXISTS crawl_candidates(id INTEGER PRIMARY KEY, source TEXT REFERENCES crawl_sources(name), work TEXT UNIQUE, title TEXT, author TEXT, digest TEXT UNIQUE, evidence TEXT, category TEXT, reason TEXT, match_key TEXT, flag TEXT, status TEXT DEFAULT 'pending', created INTEGER);
CREATE INDEX IF NOT EXISTS crawl_match ON crawl_candidates(match_key);
"""
def clean(s, n=160):
    if not isinstance(s, str) or not s.strip() or len(s)>n or any(ord(c)<32 for c in s):
        raise ValueError('invalid field')
    return s.strip()

def norm(s):
    return re.sub(r'[\W_]', '', unicodedata.normalize('NFKC', s).casefold())

def classify(title):
    for label, words in [('科幻','科幻|星际|太空|science fiction'),('武侠','江湖|武侠|剑客'),('悬疑','侦探|推理|detective|mystery'),('历史','历史|三国|history')]:
        m = re.search(words, title, re.I)
        if m:
            return label, m.group()
    return '未分类','无命中'

def migrate(db):
    with db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('SELECT title,sha256 FROM files LIMIT 0')
        for sql in SCHEMA.strip().split(';'):
            if sql.strip():
                db.execute(sql)

def add(db, source, work, title, author, evidence, digest=None):
    key = norm(title)+'|'+norm(author)
    if db.execute('SELECT 1 FROM crawl_candidates WHERE work=? OR digest=?',(work,digest)).fetchone():
        return 'duplicate candidate'
    if digest and db.execute('SELECT 1 FROM files WHERE sha256=?',(digest,)).fetchone():
        return 'duplicate files.sha256'
    flag = ''
    if db.execute('SELECT 1 FROM crawl_candidates WHERE match_key=?',(key,)).fetchone():
        flag = 'similar title/author'
    elif db.execute('SELECT 1 FROM files WHERE title=?',(title,)).fetchone():
        flag = 'same site title'
    label, reason = classify(title)
    db.execute('INSERT INTO crawl_candidates(source,work,title,author,digest,evidence,category,reason,match_key,flag,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
               (source,work,title,author,digest,evidence,label,reason,key,flag,int(time.time())))
    return flag or 'pending'

def local(db,path,title,author,rights,proof):
    if rights not in ('owned','licensed') or not path.lower().endswith('.txt') or not os.path.isfile(path) or os.path.islink(path):
        raise ValueError('source rejected')
    proof = clean(proof,500)
    with open(path,'rb') as f:
        raw = f.read(LIMIT+1)
    if not raw.strip() or len(raw)>LIMIT or b'\0' in raw:
        raise ValueError('invalid TXT')
    raw.decode('utf-8-sig')
    digest = hashlib.sha256(raw).hexdigest()
    with db:
        db.execute('BEGIN IMMEDIATE')
        return add(db,'local','local:'+digest,clean(title),clean(author),rights+': '+proof,digest)

def public(ip):
    a = ipaddress.ip_address(ip)
    if not a.is_global or a.is_multicast or a.is_reserved or a.is_loopback or a.is_link_local or a.is_private:
        raise ValueError('blocked address')
    return ip

def search(q):
    ip = public(socket.gethostbyname(HOST))
    conn = http.client.HTTPSConnection(HOST,timeout=8)
    # Pin validated IPv4 while retaining TLS hostname verification.
    conn._create_connection = lambda addr,timeout,source_address: socket.create_connection((ip,443),timeout)
    try:
        conn.request('GET','/search.json?'+urlencode(dict(q=clean(q,80),limit=10,fields='key,title,author_name')),
                     headers={'User-Agent':'TXTsiteCatalog/1.0','Accept':'application/json'})
        r = conn.getresponse()
        if r.status != 200 or r.headers.get_content_type() != 'application/json':
            raise ValueError('unexpected response')
        raw = r.read(262145)
        if len(raw)>262144:
            raise ValueError('oversized')
        return json.loads(raw.decode('utf8'))['docs']
    finally:
        conn.close()

def enqueue(db,q):
    with db:
        db.execute('BEGIN IMMEDIATE')
        q = clean(q,80)
        if db.execute("SELECT 1 FROM crawl_jobs WHERE query=? AND state IN ('queued','running')",(q,)).fetchone():
            return 'already queued'
        return db.execute('INSERT INTO crawl_jobs(query) VALUES(?)',(q,)).lastrowid

def once(db,fetch=search):
    with db:
        db.execute('BEGIN IMMEDIATE')
        now = int(time.time())
        db.execute("UPDATE crawl_jobs SET state='failed',error='expired' WHERE state='running' AND lease<=? AND attempts>=3",(now,))
        if db.execute("SELECT next_at FROM crawl_sources WHERE name='openlibrary'").fetchone()[0]>now:
            return 'cooldown'
        row = db.execute("SELECT id,query,attempts FROM crawl_jobs WHERE state='queued' OR (state='running' AND lease<=?) ORDER BY id LIMIT 1",(now,)).fetchone()
        if not row:
            return 'idle'
        i,q,k = row
        db.execute("UPDATE crawl_jobs SET state='running',lease=?,attempts=attempts+1 WHERE id=?",(now+90,i))
        db.execute("UPDATE crawl_sources SET next_at=? WHERE name='openlibrary'",(now+5,))
    try:
        docs = fetch(q)
        if not isinstance(docs,list):
            raise ValueError()
        with db:
            db.execute('BEGIN IMMEDIATE')
            if not db.execute("UPDATE crawl_jobs SET state='done',error=NULL WHERE id=? AND attempts=? AND state='running'",(i,k+1)).rowcount:
                return 'stale'
            results = []
            for d in docs[:10]:
                key = d['key']
                if not re.fullmatch(r'/works/OL[0-9]{1,16}W',key):
                    raise ValueError()
                names = d.get('author_name') or ['未知']
                if not isinstance(names,list):
                    raise ValueError()
                results.append(add(db,'openlibrary',key,clean(d['title']),clean(names[0]),
                                   'metadata only https://'+HOST+key))
            return results
    except Exception as exc:
        with db:
            db.execute("UPDATE crawl_jobs SET state=?, error=? WHERE id=? AND attempts=?",('failed' if k>=2 else 'queued',type(exc).__name__,i,k+1))
        raise

def main():
    p = argparse.ArgumentParser()
    p.add_argument('database')
    p.add_argument('command',choices=['init','queue','once','local','list'])
    p.add_argument('args',nargs='*')
    a = p.parse_args()
    path = a.database
    if os.getenv('TXT_CRAWLER_ENABLED')!='1' or not os.path.isfile(path):
        p.error('disabled or missing site.db')
    if a.command=='init':
        # Offline copy only. Refuse uncheckpointed databases.
        if any(os.path.exists(path+s) for s in ('-wal','-journal')):
            p.error('stop writers and checkpoint first')
        with open(path,'rb') as f, open(path+'.pre-crawl','xb') as out:
            shutil.copyfileobj(f,out)
    with closing(sqlite3.connect(path,timeout=5)) as db:
        db.execute('PRAGMA foreign_keys=ON')
        if a.command=='init':
            migrate(db)
        elif a.command=='queue':
            print(enqueue(db,*a.args))
        elif a.command=='once':
            if os.getenv('TXT_CRAWLER_NETWORK')!='1':
                p.error('network disabled')
            print(once(db))
        elif a.command=='local':
            print(local(db,*a.args))
        else:
            for sql in ('SELECT id,state,attempts,error FROM crawl_jobs','SELECT id,title,author,category,reason,flag,status,evidence FROM crawl_candidates'):
                for row in db.execute(sql+' ORDER BY id DESC LIMIT 30'):
                    print(json.dumps(row,ensure_ascii=False))

if __name__=='__main__':
    main()

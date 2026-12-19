import ast, os, sqlite3, tempfile, unittest
from unittest.mock import patch
import catalog_mvp as c

class Tests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.execute('CREATE TABLE files(title TEXT,sha256 TEXT)')
        c.migrate(self.db)
        self.doc = dict(key='/works/OL12W',title='星际',author_name=['作者'])
    def test_queue(self):
        c.migrate(self.db)
        self.assertEqual(c.enqueue(self.db,'书'),1)
        self.assertEqual(c.enqueue(self.db,'书'),'already queued')
        self.assertEqual(c.once(self.db,lambda q:[self.doc]*2),['pending','duplicate candidate'])
        self.assertEqual(c.once(self.db),'cooldown')
    def test_retry(self):
        c.enqueue(self.db,'x')
        for i in range(3):
            with self.db:
                self.db.execute('UPDATE crawl_sources SET next_at=0')
            with self.assertRaises(ValueError):
                c.once(self.db,lambda q:[self.doc,dict(key='https://invalid')])
        self.assertEqual(self.db.execute('SELECT state FROM crawl_jobs').fetchone()[0],'failed')
        self.assertFalse(self.db.execute('SELECT * FROM crawl_candidates').fetchone())
    def test_ip(self):
        for ip in ['127.0.0.1','10.0.0.1','169.254.169.254','224.0.0.1','::1']:
            with self.assertRaises(ValueError):
                c.public(ip)
    def test_local(self):
        with tempfile.TemporaryDirectory() as root:
            path=os.path.join(root,'book.txt')
            with open(path,'wb') as f:
                f.write(b'book')
            args=(self.db,path,'A','B','owned','record-1')
            with self.assertRaises(ValueError):
                c.local(*args[:-1],'')
            self.assertEqual(c.local(*args),'pending')
            self.assertEqual(c.local(*args),'duplicate candidate')
            self.db.execute('INSERT INTO files SELECT title,digest FROM crawl_candidates')
            self.db.execute('DELETE FROM crawl_candidates')
            self.db.commit()
            self.assertEqual(c.local(*args),'duplicate files.sha256')
    def test_weak(self):
        c.enqueue(self.db,'x')
        self.assertEqual(c.once(self.db,lambda q:[self.doc,dict(self.doc,key='/works/OL13W',title='星 际')])[1],'similar title/author')
        self.assertEqual(c.classify('星际')[0],'科幻')
        self.assertEqual(c.classify('X')[0],'未分类')
    def test_closed(self):
        with patch.dict(os.environ,{},clear=True),patch('sys.argv',['cli',__file__,'init']),patch('sqlite3.connect') as connect:
            with self.assertRaises(SystemExit):
                c.main()
            connect.assert_not_called()
    def test_expired(self):
        c.enqueue(self.db,'x')
        with self.db:
            self.db.execute("UPDATE crawl_jobs SET state='running',lease=1,attempts=1")
        self.assertEqual(c.once(self.db,lambda q:[]),[])
    def test_http(self):
        with patch('socket.gethostbyname',return_value='8.8.8.8'),patch('http.client.HTTPSConnection') as client:
            r=client.return_value.getresponse.return_value
            r.status=302
            with self.assertRaises(ValueError):
                c.search('a&b')
            r.status=200
            r.headers.get_content_type.return_value='application/json'
            r.read.return_value=b'x'*262145
            with self.assertRaises(ValueError):
                c.search('x')
            r.read.return_value=b'{"docs":[]}'
            self.assertEqual(c.search('x'),[])

if __name__=='__main__':
    unittest.main()

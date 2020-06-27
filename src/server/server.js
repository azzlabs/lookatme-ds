const express = require('express');
const session = require('express-session');
const MongoDBSess = require('connect-mongodb-session')(session);
const Database = require('./database.js');
const AdminPage = require('./admin_pages.js');
const Helpers = require('./helpers.js');
const options = {
    db_config: {
        url: 'mongodb://localhost:27017/',
        db_name: 'lookatme',
        sess_collection: 'lam_sessions',
        sess_db_url: 'mongodb://localhost:27017/lookatme'
    }
};

// HTTP server setup
const app = express();
app.use('/assets', express.static('assets', { root: __dirname + '/../..' }));
app.use('/favicon.ico', express.static('assets/favicon.ico', { root: __dirname + '/../..' }));
// app.set('trust proxy', 1) // trust first proxy
app.use(session({
  secret: 'OOOOh nice',
  resave: false,
  saveUninitialized: true,
  unset: 'destroy',
  store: new MongoDBSess({ uri: options.db_config.sess_db_url, collection: options.db_config.sess_collection })
  // cookie: { secure: true }
}));
app.use(express.urlencoded({ extended: true }));

const port = 3000;
app.listen(port);
console.log(`Server listening on port ${port}`);

app.set('view engine', 'ejs');
app.set('views', __dirname + '/../views');

app.get('/', function(req, res) {
    const page = new Helpers(req, res);
    page.resRender('index', { cont: 'Count ' + req.session.count });
});

app.get('/admin/:admin_page', async function(req, res) {
    const admin = new AdminPage(db, new Helpers(req, res));
    admin.dispatchPage();
});
app.get('/admin/:admin_page/:res_id', async function(req, res) {
    const admin = new AdminPage(db, new Helpers(req, res));
    admin.dispatchPage();
});

app.post('/admin/:admin_page', async function(req, res) {
    const admin = new AdminPage(db, new Helpers(req, res));
    admin.dispatchPost();
});

app.use(function(req, res) {
    const page = new Helpers(req, res);
    page.return404();
});

const db = new Database(options.db_config);

// testfn();

async function testfn() {
    await db.open();
    var test = await db.getJoined('displays', {
        from: 'channels',
        localField: 'dis_cha_id',
        foreignField: '_id',
        as: 'dis_cha'
    });
    console.log(JSON.stringify(test[0].dis_cha));
    db.close();
}

const express = require('express');
const session = require('express-session');
const Database = require('./database.js');
const AdminPage = require('./admin_pages.js');
const options = {
    db_config: {
        url: 'mongodb://localhost:27017/',
        db_name: 'lookatme'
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
  // cookie: { secure: true }
}));

const port = 3000;
app.listen(port);
console.log(`Server listening on port ${port}`);

app.set('view engine', 'ejs');
app.set('views', __dirname + '/../views');

app.get('/', function(req, res) {
    res.render('template/backend', { viewname: 'index', options: false });
});

app.get('/admin/:admin_page', async function(req, res) {
    const admin = new AdminPage(db);
    admin.dispatchPage(res, req.params.admin_page);
});
app.get('/admin/:admin_page/:res_id', async function(req, res) {
    const admin = new AdminPage(db);
    admin.dispatchPage(res, req.params.admin_page, req.params.res_id);
});

app.use(function(req, res) {
    res.status(404).render('template/backend', { viewname: '404_page', options: false });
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

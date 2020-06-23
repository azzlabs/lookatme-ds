const express = require('express');
const session = require('express-session');
const options = {
    backend_pages: ['displays_list'],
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
    if (options.backend_pages.includes(req.params.admin_page)) {
        await db.open();
        var data = await db.getResult();
        res.render('template/backend', { viewname: 'backend_pages/' + req.params.admin_page, options: { data: data } });
        db.close();
    } else {
        res.status(404).render('template/backend', { viewname: '404_page', options: false });
    }
});

app.use(function(req, res) {
    res.status(404).render('template/backend', { viewname: '404_page', options: false });
});

const database = require('./database.js');
const db = new database(options.db_config);

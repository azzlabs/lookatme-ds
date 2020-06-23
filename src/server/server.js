const express = require('express');

// Setup an Express server
const app = express();
app.use('/assets', express.static('assets', { root: __dirname + '/../..' }));
app.use('/favicon.ico', express.static('assets/favicon.ico', { root: __dirname + '/../..' }));

// Listen on port
const port = 3000;
app.listen(port);
console.log(`Server listening on port ${port}`);

app.set('view engine', 'ejs');
app.set('views', __dirname + '/../views');

app.get('/', function(req, res) {
    res.render('template/backend', { viewname: 'index', options: false });
});

app.use(function(req, res) {
    res.status(404).render('template/backend', { viewname: '404_page', options: false });
});
'use strict';

// Admin application (served on admin.port, meant to be exposed behind an
// authenticating reverse proxy). It never shares routes or pages with the
// clock display in ../display. Only the dashboard look (core/public) is shared.

const path = require('path');
const express = require('express');
const auth = require('./auth');

auth.logStatus();

const app = express();
app.disable('x-powered-by');

app.use(auth.basicAuth);

app.use(express.static(path.join(__dirname, 'public')));
app.use('/shared', express.static(path.join(__dirname, '..', 'core', 'public')));

app.use('/api', require('./routes/info'));
app.use('/api', require('./routes/config'));
app.use('/api', require('./routes/workbench'));
app.use('/api', require('./routes/data'));
app.use('/api', require('./routes/sources'));
app.use('/auth', require('./routes/auth'));

module.exports = app;

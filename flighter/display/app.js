'use strict';

// Clock display application (served on server.port).
// It only exposes the dashboard and read-only data. Admin features live in ../admin.

const path = require('path');
const express = require('express');

const app = express();
app.disable('x-powered-by');

app.use(express.static(path.join(__dirname, 'public')));
app.use('/shared', express.static(path.join(__dirname, '..', 'core', 'public'))); // dashboard look shared with the admin preview

app.use('/api', require('./routes/weather'));
app.use('/api', require('./routes/schedules'));
app.use('/api', require('./routes/settings'));

module.exports = app;

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const seed = require('./db/seed');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/auth',       require('./routes/auth'));
app.use('/api/products',   require('./routes/products'));
app.use('/api/bom',        require('./routes/bom').router);
app.use('/api/stock',      require('./routes/stock').router);
app.use('/api/production', require('./routes/production'));
app.use('/api/sales',      require('./routes/sales'));
app.use('/api',            require('./routes/reports'));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Frontend is in ./frontend/dist relative to this file's directory
const frontendPath = path.join(__dirname, '../frontend/dist');
console.log('Frontend path:', frontendPath, '| Exists:', fs.existsSync(frontendPath));
if (fs.existsSync(frontendPath)) {
  app.use(express.static(frontendPath));
  app.get('*', (req, res) => res.sendFile(path.join(frontendPath, 'index.html')));
}

const PORT = process.env.PORT || 3001;
seed().then(() => {
  app.listen(PORT, '0.0.0.0', () => console.log('Running on port', PORT));
}).catch(e => { console.error(e); process.exit(1); });

const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const path = require('path');

const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

async function createDefaultUser() {
  const username = 'admin';
  const password = 'admin123';
  const email = 'admin@tkawa.com';
  const role = 'admin';

  // Check if user already exists
  db.get(`SELECT id FROM users WHERE username = ?`, [username], async (err, existing) => {
    if (err) {
      console.error('Error checking user:', err.message);
      db.close();
      return;
    }

    if (existing) {
      console.log('Default user already exists. Updating password...');
      const passwordHash = await bcrypt.hash(password, 10);
      db.run(`UPDATE users SET password_hash = ?, role = ?, is_active = 1 WHERE username = ?`,
        [passwordHash, role, username],
        function(err) {
          if (err) {
            console.error('Error updating user:', err.message);
          } else {
            console.log('✓ Default user password updated successfully!');
            console.log('Username: admin');
            console.log('Password: admin123');
          }
          db.close();
        }
      );
    } else {
      console.log('Creating default user...');
      const passwordHash = await bcrypt.hash(password, 10);
      
      db.run(`INSERT INTO users (username, email, password_hash, role, is_active)
              VALUES (?, ?, ?, ?, ?)`,
        [username, email, passwordHash, role, 1],
        function(err) {
          if (err) {
            console.error('Error creating user:', err.message);
          } else {
            console.log('✓ Default user created successfully!');
            console.log('Username: admin');
            console.log('Password: admin123');
          }
          db.close();
        }
      );
    }
  });
}

createDefaultUser();

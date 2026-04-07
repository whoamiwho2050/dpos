/**
 * Script to create a default super admin user
 * Run this once to set up your first super admin account
 * 
 * Usage: node server/createSuperAdmin.js
 */

const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const path = require('path');

const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

async function createSuperAdmin() {
  const username = process.argv[2] || 'superadmin';
  const password = process.argv[3] || 'superadmin123';
  const email = process.argv[4] || 'superadmin@tkawa.com';
  const fullName = process.argv[5] || 'Super Administrator';

  console.log('Creating super admin user...');
  console.log(`Username: ${username}`);
  console.log(`Email: ${email}`);

  // Check if super admin already exists
  db.get(`SELECT id FROM super_admins WHERE username = ? OR email = ?`, [username, email], async (err, existing) => {
    if (err) {
      console.error('Error checking super admin:', err.message);
      db.close();
      return;
    }

    if (existing) {
      console.log('Super admin already exists. Updating password...');
      const passwordHash = await bcrypt.hash(password, 10);
      db.run(`UPDATE super_admins SET password_hash = ?, is_active = 1, full_name = ? WHERE username = ?`,
        [passwordHash, fullName, username],
        function(err) {
          if (err) {
            console.error('Error updating super admin:', err.message);
          } else {
            console.log('✓ Super admin password updated successfully!');
            console.log(`Username: ${username}`);
            console.log(`Password: ${password}`);
            console.log('\n⚠️  IMPORTANT: Change this password after first login!');
          }
          db.close();
        }
      );
    } else {
      console.log('Creating new super admin...');
      const passwordHash = await bcrypt.hash(password, 10);
      
      db.run(`INSERT INTO super_admins (username, email, password_hash, full_name, is_active)
              VALUES (?, ?, ?, ?, ?)`,
        [username, email, passwordHash, fullName, 1],
        function(err) {
          if (err) {
            console.error('Error creating super admin:', err.message);
          } else {
            console.log('✓ Super admin created successfully!');
            console.log(`Username: ${username}`);
            console.log(`Password: ${password}`);
            console.log(`Email: ${email}`);
            console.log('\n⚠️  IMPORTANT: Change this password after first login!');
            console.log('\nAccess the super admin panel at: http://localhost:4000/super-admin/login');
          }
          db.close();
        }
      );
    }
  });
}

createSuperAdmin();

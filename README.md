# Six FindIt

A lost and found web app for Mardan. DBMS 3rd semester project.

Live site: https://sixfindit.page.gd

This repository shows the front-end files (styles, scripts and images).
The backend source code and database scripts are encrypted in `backend.aes`.

## Installation
1. Install XAMPP and start Apache and MySQL.
2. Extract the zip and put the six-findit folder in C:\xampp\htdocs\.
3. In phpMyAdmin, import database/schema.sql, then database/seed.sql.
4. Select six_findit_db and import these:
5. database/migrations/003_notifications.sql
6. database/migrations/004_verification_policies.sql
7. database/advanced_features.sql
8. Copy config/local.sample.php to config/local.php and set his database details. XAMPP usually uses port 3306, while yours uses 3307.
8. Create an admin account in Command Prompt:
9. cd C:\xampp\htdocs\six-findit
10. C:\xampp\php\php.exe database\create_superadmin.php
11. Open http://localhost/six-findit/.

## Important
Copyright (c) 2027 Hamza Ahmad. All rights reserved.
No permission is given to copy, reuse or submit this work as your own.
If you want the full source file, contact the give below.

Link: https://discord.com/users/1024674906681659396

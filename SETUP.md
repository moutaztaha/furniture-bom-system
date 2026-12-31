# Quick Setup Guide - BOM Management System

## 🚀 Quick Start (5 Minutes)

### Prerequisites
- Windows 10/11
- Node.js 14+ ([Download here](https://nodejs.org/))

### Installation Steps

1. **Extract Files**
   ```
   Extract to: C:\BOM-System
   ```

2. **Install Dependencies**
   ```bash
   cd C:\BOM-System
   npm install
   cd client
   npm install
   cd ..
   ```

3. **Start Application**
   
   **Terminal 1 (Backend):**
   ```bash
   npm run dev
   ```
   
   **Terminal 2 (Frontend):**
   ```bash
   cd client
   set PORT=3002
   npm start
   ```

4. **Access Application**
   - Open browser: http://localhost:3002
   - Sample data is pre-loaded

## 🌐 Network Access Setup

### Make Available to Other Computers

1. **Find Your IP Address**
   ```bash
   ipconfig
   ```
   Note your IPv4 address (e.g., 192.168.1.100)

2. **Configure Firewall**
   - Windows Defender Firewall → Allow an app
   - Add `node.exe` (C:\Program Files\nodejs\node.exe)
   - Enable Private and Public networks

3. **Access from Other PCs**
   ```
   http://[YOUR-IP]:3002
   Example: http://192.168.1.100:3002
   ```

## 📊 Sample Data Included

The system comes with pre-loaded sample data:

### Materials (15 items)
- Wood panels, hardware, finishes
- Realistic pricing and supplier information
- Price history for trend analysis

### BOM Models (3 models)
- Kitchen Base Cabinet
- Kitchen Wall Cabinet  
- Kitchen Tall Cabinet
- Complete material lists with quantities

### Sample Orders (2 orders)
- Residential kitchen project
- Commercial office project
- Ready for purchase order generation

## 🔧 Production Deployment

For permanent installation:

1. **Build Frontend**
   ```bash
   cd client
   npm run build
   cd ..
   ```

2. **Start Production Server**
   ```bash
   npm start
   ```
   Access at: http://localhost:3001

For development:
- Backend: `http://localhost:3001`
- Frontend (CRA dev): set `PORT=3006` then run `npm start` in `client/`

## 📁 Important Files

- **Database**: `data/bom_system.db` (backup this file!)
- **Uploads**: `uploads/` (temporary Excel imports)
- **Logs**: Check Command Prompt for errors

## 🆘 Troubleshooting

### Port Already in Use
```bash
# Kill existing Node processes
taskkill /f /im node.exe
```

### Database Issues
- Ensure `data/` folder exists
- Check file permissions
- Restart application

### Network Access Problems
- Verify firewall settings
- Check IP address
- Ensure same network

## 📞 Quick Support

**Common Commands:**
```bash
# Check Node.js version
node --version

# Check running processes
netstat -ano | findstr :3001
netstat -ano | findstr :3002

# Kill specific process
taskkill /PID [process_id] /F
```

**File Locations:**
- Main app: `server.js`
- Frontend: `client/src/`
- Database: `data/bom_system.db`
- API routes: `routes/`

---

✅ **Success Indicators:**
- Backend shows: "Server running on http://localhost:3001"
- Frontend shows: "webpack compiled with warnings"
- Browser loads dashboard with sample data

🎯 **Ready to Use:**
- Add your materials
- Create your BOMs
- Process customer orders
- Generate purchase orders
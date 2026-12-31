# Deployment Guide - BOM Management System

## 🏭 Production Deployment Options

### Option 1: Single Computer Setup

**Best for:** Small shops, single-user operation

1. **Install on Main Computer**
   ```bash
   cd C:\BOM-System
   npm run setup
   npm start
   ```

2. **Access Locally**
   - URL: http://localhost:3001
   - All data stored locally
   - No network configuration needed

### Option 2: Network Server Setup

**Best for:** Multi-user shops, shared access

1. **Dedicated Server Computer**
   - Install on a dedicated Windows PC
   - Ensure 24/7 operation capability
   - Minimum 8GB RAM recommended

2. **Network Configuration**
   ```bash
   # Find server IP
   ipconfig
   
   # Configure firewall
   netsh advfirewall firewall add rule name="BOM System" dir=in action=allow protocol=TCP localport=3001
   ```

3. **Start Production Server**
   ```bash
   npm run setup
   npm start
   ```

4. **Client Access**
   - All users access: http://[SERVER-IP]:3001
   - Example: http://192.168.1.100:3001

### Option 3: Cloud/VPS Deployment

**Best for:** Remote access, multiple locations

1. **Server Requirements**
   - Windows Server 2019/2022 or Windows 10/11
   - 2GB RAM minimum, 4GB recommended
   - 10GB storage minimum
   - Static IP address

2. **Security Setup**
   ```bash
   # Configure Windows Firewall
   netsh advfirewall firewall add rule name="BOM HTTP" dir=in action=allow protocol=TCP localport=3001
   
   # Optional: Setup HTTPS (recommended for internet access)
   # Use reverse proxy like IIS or nginx
   ```

## 🔒 Security Considerations

### Local Network Deployment

1. **Firewall Configuration**
   - Only allow access from trusted IP ranges
   - Block external internet access
   - Use Windows Defender Firewall rules

2. **User Access Control**
   - Document who has access
   - Regular password changes for server
   - Monitor access logs

3. **Data Protection**
   ```bash
   # Regular database backups
   copy "data\bom_system.db" "backups\bom_system_%date%.db"
   
   # Automated backup script (create backup.bat)
   @echo off
   set backup_dir=C:\BOM-Backups
   if not exist %backup_dir% mkdir %backup_dir%
   copy "data\bom_system.db" "%backup_dir%\bom_system_%date:~-4,4%%date:~-10,2%%date:~-7,2%.db"
   ```

### Internet Deployment

1. **HTTPS Setup** (Required for internet access)
   - Use Let's Encrypt or commercial SSL certificate
   - Configure reverse proxy (IIS/nginx)
   - Force HTTPS redirects

2. **Authentication** (Recommended addition)
   - Consider adding user login system
   - Implement session management
   - Add role-based access control

## 📊 Performance Optimization

### Database Optimization

1. **Regular Maintenance**
   ```sql
   -- Run monthly via SQLite command line
   VACUUM;
   ANALYZE;
   ```

2. **Index Optimization**
   - Database already includes necessary indexes
   - Monitor query performance
   - Archive old data annually

3. **Backup Strategy**
   ```bash
   # Daily backup script
   robocopy "C:\BOM-System\data" "D:\BOM-Backups\%date%" bom_system.db
   
   # Weekly full system backup
   robocopy "C:\BOM-System" "D:\BOM-Backups\Full\%date%" /E /XD node_modules client\node_modules
   ```

### System Performance

1. **Hardware Recommendations**
   
   **Minimum (1-5 users):**
   - CPU: Dual-core 2.5GHz
   - RAM: 4GB
   - Storage: 100GB available
   - Network: 100Mbps

   **Recommended (5-20 users):**
   - CPU: Quad-core 3.0GHz
   - RAM: 8GB
   - Storage: 500GB SSD
   - Network: 1Gbps

   **High Performance (20+ users):**
   - CPU: 8-core 3.5GHz
   - RAM: 16GB
   - Storage: 1TB NVMe SSD
   - Network: 1Gbps+ with QoS

2. **Windows Optimization**
   ```bash
   # Disable unnecessary services
   sc config "Windows Search" start= disabled
   sc config "Superfetch" start= disabled
   
   # Set high performance power plan
   powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c
   ```

## 🌐 Network Architecture

### Small Office (5-10 users)

```
[Server PC] ──── [Network Switch] ──── [User PCs]
     │                                      │
[Database]                            [Web Browsers]
```

**Setup:**
- Single server computer
- Gigabit switch
- All users on same subnet
- Simple Windows file sharing for backups

### Medium Business (10-50 users)

```
[Dedicated Server] ──── [Managed Switch] ──── [User PCs]
        │                      │                   │
   [RAID Storage]         [VLAN Config]      [Web Browsers]
        │                      │
   [Backup System]       [Network Monitoring]
```

**Setup:**
- Dedicated server hardware
- RAID 1 for data protection
- Managed network switch
- VLAN separation for security
- Network monitoring tools

### Enterprise (50+ users)

```
[Load Balancer] ──── [App Servers] ──── [Database Cluster]
       │                   │                    │
[Internet/WAN]         [App Logic]        [Data Storage]
       │                   │                    │
[Remote Users]      [Business Logic]     [Backup Systems]
```

**Setup:**
- Multiple application servers
- Database clustering/replication
- Load balancing
- Professional backup solutions
- Monitoring and alerting

## 🔧 Maintenance Procedures

### Daily Tasks (Automated)

1. **Health Check Script** (healthcheck.bat)
   ```batch
   @echo off
   echo Checking BOM System Health...
   
   # Check if service is running
   netstat -ano | findstr :3001
   if %errorlevel% neq 0 (
       echo ERROR: BOM System not running
       # Restart service
       cd C:\BOM-System
       npm start
   ) else (
       echo OK: BOM System running
   )
   
   # Check database size
   for %%A in (data\bom_system.db) do echo Database size: %%~zA bytes
   
   # Check disk space
   for /f "tokens=3" %%a in ('dir C:\ /-c ^| find "bytes free"') do echo Free space: %%a
   ```

2. **Automated Backup** (backup.bat)
   ```batch
   @echo off
   set backup_dir=D:\BOM-Backups\%date:~-4,4%-%date:~-10,2%-%date:~-7,2%
   mkdir %backup_dir%
   
   # Backup database
   copy "C:\BOM-System\data\bom_system.db" "%backup_dir%\"
   
   # Backup uploads
   robocopy "C:\BOM-System\uploads" "%backup_dir%\uploads" /E
   
   # Clean old backups (keep 30 days)
   forfiles /p D:\BOM-Backups /d -30 /c "cmd /c rmdir /s /q @path"
   ```

### Weekly Tasks

1. **Performance Review**
   - Check system resource usage
   - Review error logs
   - Monitor database growth
   - Test backup restoration

2. **Security Updates**
   - Update Node.js if needed
   - Review access logs
   - Check firewall rules
   - Verify backup integrity

### Monthly Tasks

1. **Database Maintenance**
   ```bash
   # Connect to SQLite database
   sqlite3 data/bom_system.db
   
   # Run maintenance commands
   VACUUM;
   ANALYZE;
   PRAGMA integrity_check;
   ```

2. **System Cleanup**
   - Clear temporary files
   - Archive old uploads
   - Review and clean logs
   - Update documentation

### Quarterly Tasks

1. **Capacity Planning**
   - Review storage usage
   - Plan for growth
   - Evaluate performance
   - Consider hardware upgrades

2. **Disaster Recovery Testing**
   - Test backup restoration
   - Verify recovery procedures
   - Update disaster recovery plan
   - Train staff on procedures

## 📞 Support and Troubleshooting

### Common Issues

1. **Service Won't Start**
   ```bash
   # Check port availability
   netstat -ano | findstr :3001
   
   # Kill conflicting process
   taskkill /PID [process_id] /F
   
   # Restart service
   cd C:\BOM-System
   npm start
   ```

2. **Database Corruption**
   ```bash
   # Check database integrity
   sqlite3 data/bom_system.db "PRAGMA integrity_check;"
   
   # Restore from backup if needed
   copy "D:\BOM-Backups\[date]\bom_system.db" "data\bom_system.db"
   ```

3. **Network Access Issues**
   ```bash
   # Test connectivity
   telnet [server-ip] 3001
   
   # Check firewall
   netsh advfirewall firewall show rule name="BOM System"
   
   # Reset network configuration
   netsh int ip reset
   netsh winsock reset
   ```

### Monitoring Setup

1. **Windows Performance Monitor**
   - Monitor CPU, RAM, Disk usage
   - Set alerts for high usage
   - Log performance data

2. **Event Log Monitoring**
   - Monitor Application logs
   - Set up email alerts
   - Regular log review

3. **Custom Monitoring Script** (monitor.ps1)
   ```powershell
   # Check service health
   $process = Get-Process -Name "node" -ErrorAction SilentlyContinue
   if (-not $process) {
       Write-Host "ERROR: BOM System not running" -ForegroundColor Red
       # Send email alert or restart service
   }
   
   # Check database size
   $dbSize = (Get-Item "C:\BOM-System\data\bom_system.db").Length
   Write-Host "Database size: $($dbSize / 1MB) MB"
   
   # Check disk space
   $freeSpace = (Get-WmiObject -Class Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace
   Write-Host "Free space: $($freeSpace / 1GB) GB"
   ```

## 📋 Deployment Checklist

### Pre-Deployment

- [ ] Hardware meets requirements
- [ ] Windows updates installed
- [ ] Node.js installed and tested
- [ ] Network configuration planned
- [ ] Backup strategy defined
- [ ] Security measures planned

### Deployment

- [ ] Application files copied
- [ ] Dependencies installed (`npm run setup`)
- [ ] Database initialized
- [ ] Sample data loaded
- [ ] Network access configured
- [ ] Firewall rules created
- [ ] SSL certificate installed (if needed)

### Post-Deployment

- [ ] Application accessible from all client machines
- [ ] All features tested
- [ ] Backup system operational
- [ ] Monitoring configured
- [ ] User training completed
- [ ] Documentation distributed
- [ ] Support procedures established

### Go-Live

- [ ] Final data migration (if applicable)
- [ ] User accounts created
- [ ] Production data loaded
- [ ] System performance verified
- [ ] Backup verified
- [ ] Support team notified
- [ ] Users notified of go-live

---

## 🆘 Emergency Procedures

### System Down

1. **Immediate Response**
   - Check server power and network
   - Verify Windows is running
   - Check Node.js process status
   - Review recent error logs

2. **Recovery Steps**
   ```bash
   # Quick restart
   cd C:\BOM-System
   npm start
   
   # If database issues
   copy "D:\BOM-Backups\[latest]\bom_system.db" "data\bom_system.db"
   npm start
   ```

### Data Loss

1. **Assessment**
   - Determine scope of data loss
   - Identify last known good backup
   - Estimate recovery time

2. **Recovery**
   ```bash
   # Stop service
   taskkill /f /im node.exe
   
   # Restore database
   copy "D:\BOM-Backups\[date]\bom_system.db" "data\bom_system.db"
   
   # Restart service
   npm start
   ```

### Security Breach

1. **Immediate Actions**
   - Disconnect from network
   - Change all passwords
   - Review access logs
   - Contact IT security team

2. **Recovery**
   - Scan for malware
   - Restore from clean backup
   - Update security measures
   - Monitor for suspicious activity

---

**For technical support during deployment, refer to the main README.md file or contact your system administrator.**
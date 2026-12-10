@echo off
echo Opening Windows Firewall for Knit Private LAN (ports 7777, 7778, 7779, 5353)...
netsh advfirewall firewall delete rule name="NexusHub HTTP" >nul 2>&1
netsh advfirewall firewall delete rule name="NexusHub HTTPS" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit HTTP" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit HTTPS" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit LAN Discovery" >nul 2>&1
netsh advfirewall firewall delete rule name="Knit mDNS" >nul 2>&1
netsh advfirewall firewall add rule name="Knit HTTP" dir=in action=allow protocol=TCP localport=7777 profile=any remoteip=localsubnet,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12
netsh advfirewall firewall add rule name="Knit HTTPS" dir=in action=allow protocol=TCP localport=7778 profile=any remoteip=localsubnet,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12
netsh advfirewall firewall add rule name="Knit LAN Discovery" dir=in action=allow protocol=UDP localport=7779 profile=any remoteip=localsubnet,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12
netsh advfirewall firewall add rule name="Knit mDNS" dir=in action=allow protocol=UDP localport=5353 profile=any remoteip=localsubnet,192.168.0.0/16,10.0.0.0/8,172.16.0.0/12
echo Done! Your phone on your Private Wi-Fi can now connect seamlessly.
pause

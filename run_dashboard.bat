@echo off
title SalesPulse Analytics Dashboard Local Server
echo ======================================================================
echo           SalesPulse Analytics Dashboard Local Web Server
echo ======================================================================
echo.
echo Launching default web browser to http://localhost:8080 ...
start http://localhost:8080
echo.
echo Starting local web server on port 8080...
echo (Press Ctrl+C in this terminal window to stop the server).
echo.
echo ======================================================================
python -m http.server 8080

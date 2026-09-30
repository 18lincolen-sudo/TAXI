# Disaster Recovery Plan (DRP) for Taxi Dispatch System

**Status:** Draft v1.0  
**Last Updated:** 29/01/2026

---

## 1. System Overview & Critical Assets
The system relies on three core components. If any fails, operations are disrupted.

| Component | Criticality | Responsibility | RTO (Recovery Time Objective) |
|:----------|:------------|:---------------|:------------------------------|
| **Google Sheets (DB)** | CRITICAL | Google / Admin | 1 Hour |
| **WhatsApp Bridge** | HIGH | Local Server | 4 Hours |
| **Firebase Realtime** | HIGH | Google / Dev | 2 Hours |

---

## 2. Recovery Scenarios

### Scenario A: Accidental Deletion of Data (Sheet Clearing)
**Symptoms:** Orders or Drivers sheet is empty. Dashboard shows no data.
**Recovery Steps:**
1. **Stop Traffic:** Immediately disable the WhatsApp Bot (Set `ENABLE_AUTO_BOT` to `FALSE` in Settings).
2. **Access History:** Open the Google Sheet -> File -> Version History.
3. **Restore:** Locate the last good version (before the deletion) and click "Restore this version".
4. **Verify:** Check that `Orders` and `Drivers` sheets have data.
5. **Resume:** Re-enable the Bot.

### Scenario B: API Key Compromise (Bridge/Firebase/Google)
**Symptoms:** Unauthorized access logs, strange orders, or billing spikes.
**Recovery Steps:**
1. **Rotate Keys:**
   - **Google:** Regenerate API Key in Google Cloud Console.
   - **Firebase:** Generate new private key in Firebase Console -> Project Settings -> Service Accounts.
   - **Bridge:** Change `BRIDGE_API_KEY` in `start_bot.bat` and in System Settings.
2. **Update Secrets:**
   - Run `repairAuth()` in `code.gs` with the new Bridge Key.
   - Update `ScriptProperties` with new Firebase/Google keys.
3. **Audit:** Review `Logs` sheet for suspicious activity during the compromise window.

### Scenario C: WhatsApp Bridge Failure (Server Crash)
**Symptoms:** Bot not replying, "Bridge Unreachable" in Health Check.
**Recovery Steps:**
1. **Remote Access:** Log into the local server (via Desk/TeamViewer).
2. **Restart Service:**
   - Close any open CMD windows.
   - Double click `restart_server.bat` (or `start_bot.bat`).
3. **Re-Scan:** If the session was invalidated, open the Bridge UI (http://localhost:3000) and scan the QR code again.
4. **Verify:** Run `/health` endpoint or check Server Status in Admin Dashboard.

---

## 3. Backup Strategy
- **Automatic:** Google Sheets saves version history automatically.
- **Manual Backup:**
  - Run the `backupSystem()` function in `code.gs` weekly.
  - This creates a timestamped copy of the entire spreadsheet in the same Drive folder.

---

## 4. Emergency Contacts
- **System Architect:** Construct
- **Senior Developer:** Builder
- **Hosting Provider:** Local Station Server Support

/**
 * 🔍 Netlify Deployment Diagnostic Tool
 * 
 * This script helps diagnose why data shows as 0 on Netlify
 * and why orders don't update in the dashboard.
 * 
 * Usage: node scripts/diagnose-netlify.js
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 Starting Netlify Diagnostic Check...\n');

const issues = [];
const warnings = [];
const passed = [];

// ============================================
// 1. Check .env file exists locally
// ============================================
console.log('📁 Step 1: Checking local environment configuration...');
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
    passed.push('✅ Local .env file found');

    const envContent = fs.readFileSync(envPath, 'utf-8');
    const envVars = [
        'VITE_FIREBASE_API_KEY',
        'VITE_FIREBASE_AUTH_DOMAIN',
        'VITE_FIREBASE_DATABASE_URL',
        'VITE_FIREBASE_PROJECT_ID',
        'VITE_FIREBASE_STORAGE_BUCKET',
        'VITE_FIREBASE_MESSAGING_SENDER_ID',
        'VITE_FIREBASE_APP_ID',
        'VITE_FIREBASE_MEASUREMENT_ID',
        'VITE_FIREBASE_VAPID_KEY'
    ];

    envVars.forEach(varName => {
        if (envContent.includes(varName)) {
            passed.push(`  ✅ ${varName} defined`);
        } else {
            issues.push(`  ❌ ${varName} MISSING in .env`);
        }
    });
} else {
    issues.push('❌ .env file NOT FOUND - Firebase won\'t work locally OR on Netlify');
}

// ============================================
// 2. Check firebase-config.ts
// ============================================
console.log('\n🔥 Step 2: Checking Firebase configuration...');
const firebaseConfigPath = path.join(__dirname, '..', 'firebase-config.ts');
if (fs.existsSync(firebaseConfigPath)) {
    passed.push('✅ firebase-config.ts found');

    const configContent = fs.readFileSync(firebaseConfigPath, 'utf-8');
    if (configContent.includes('import.meta.env.VITE_FIREBASE_API_KEY')) {
        passed.push('  ✅ Uses environment variables (good for Netlify)');
    } else {
        warnings.push('  ⚠️ Config might have hardcoded values - check manually');
    }
} else {
    issues.push('❌ firebase-config.ts NOT FOUND');
}

// ============================================
// 3. Check services/api.ts for Backend URL
// ============================================
console.log('\n🌐 Step 3: Checking Backend API configuration...');
const apiPath = path.join(__dirname, '..', 'services', 'api.ts');
if (fs.existsSync(apiPath)) {
    passed.push('✅ services/api.ts found');

    const apiContent = fs.readFileSync(apiPath, 'utf-8');

    // Extract the hardcoded URL
    const urlMatch = apiContent.match(/DEFAULT_WEBAPP_URL\s*=\s*["']([^"']+)["']/);
    if (urlMatch) {
        const url = urlMatch[1];
        console.log(`\n  📍 Current Backend URL: ${url}`);
        warnings.push(`  ⚠️ Backend URL is hardcoded. Verify this is your LATEST Google Apps Script deployment URL!`);
        warnings.push(`     👉 Go to https://script.google.com/ > Deploy > Manage deployments`);
        warnings.push(`     👉 Copy the Web App URL and compare with: ${url}`);
    } else {
        issues.push('  ❌ Could not find DEFAULT_WEBAPP_URL');
    }

    // Check if it uses localStorage fallback
    if (apiContent.includes('localStorage.getItem')) {
        passed.push('  ✅ Has fallback to localStorage for dynamic URL');
    }
} else {
    issues.push('❌ services/api.ts NOT FOUND');
}

// ============================================
// 4. Check netlify.toml
// ============================================
console.log('\n🚀 Step 4: Checking Netlify configuration...');
const netlifyTomlPath = path.join(__dirname, '..', 'netlify.toml');
if (fs.existsSync(netlifyTomlPath)) {
    passed.push('✅ netlify.toml found');

    const tomlContent = fs.readFileSync(netlifyTomlPath, 'utf-8');
    if (tomlContent.includes('command = "npm run build"')) {
        passed.push('  ✅ Build command configured');
    }
    if (tomlContent.includes('publish = "dist"')) {
        passed.push('  ✅ Publish directory set to dist');
    }
    if (tomlContent.includes('[[redirects]]')) {
        passed.push('  ✅ SPA redirects configured (for React Router)');
    }
} else {
    issues.push('❌ netlify.toml NOT FOUND - Netlify might use wrong build settings');
}

// ============================================
// 5. Check .gitignore
// ============================================
console.log('\n🔒 Step 5: Checking .gitignore (security)...');
const gitignorePath = path.join(__dirname, '..', '.gitignore');
if (fs.existsSync(gitignorePath)) {
    const gitignoreContent = fs.readFileSync(gitignorePath, 'utf-8');
    if (gitignoreContent.includes('.env')) {
        passed.push('✅ .env is in .gitignore (secure)');
    } else {
        issues.push('❌ .env NOT in .gitignore - SECURITY RISK!');
    }
} else {
    warnings.push('⚠️ No .gitignore file found');
}

// ============================================
// 6. Check dist folder (build output)
// ============================================
console.log('\n📦 Step 6: Checking build output...');
const distPath = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distPath)) {
    passed.push('✅ dist/ folder exists (build has been run)');

    const indexPath = path.join(distPath, 'index.html');
    if (fs.existsSync(indexPath)) {
        passed.push('  ✅ dist/index.html found');
    } else {
        issues.push('  ❌ dist/index.html NOT FOUND - build might have failed');
    }
} else {
    warnings.push('⚠️ dist/ folder not found - run "npm run build" to test locally');
}

// ============================================
// 7. Firebase Database Rules Check Reminder
// ============================================
console.log('\n🔐 Step 7: Firebase Security Rules (manual check required)...');
warnings.push('⚠️ MANUAL CHECK NEEDED: Firebase Realtime Database Security Rules');
warnings.push('   👉 Go to: https://console.firebase.google.com/project/taxibot-ce8d1/database/taxibot-ce8d1-default-rtdb/rules');
warnings.push('   👉 Ensure read access is enabled (at least for testing):');
warnings.push('      {');
warnings.push('        "rules": {');
warnings.push('          ".read": true,  // <-- IMPORTANT for public reading');
warnings.push('          ".write": "auth != null"');
warnings.push('        }');
warnings.push('      }');

// ============================================
// 8. Google Apps Script Sync Check
// ============================================
console.log('\n🔄 Step 8: Google Apps Script Sync (manual check required)...');
warnings.push('⚠️ MANUAL CHECK NEEDED: Verify Google Sheets → Firebase Sync');
warnings.push('   👉 Open your Google Sheet');
warnings.push('   👉 Go to Extensions > Apps Script');
warnings.push('   👉 Run the function: forceSync()');
warnings.push('   👉 Check Executions for success message: "✅ Synced X orders, Y drivers"');

// ============================================
// 9. Netlify Environment Variables
// ============================================
console.log('\n⚙️ Step 9: Netlify Environment Variables (manual check required)...');
warnings.push('⚠️ CRITICAL: Netlify Environment Variables MUST be set manually!');
warnings.push('   👉 Go to: https://app.netlify.com/ > Your Site > Site configuration > Environment variables');
warnings.push('   👉 Add ALL 9 variables from your local .env file:');
warnings.push('      - VITE_FIREBASE_API_KEY');
warnings.push('      - VITE_FIREBASE_AUTH_DOMAIN');
warnings.push('      - VITE_FIREBASE_DATABASE_URL');
warnings.push('      - VITE_FIREBASE_PROJECT_ID');
warnings.push('      - VITE_FIREBASE_STORAGE_BUCKET');
warnings.push('      - VITE_FIREBASE_MESSAGING_SENDER_ID');
warnings.push('      - VITE_FIREBASE_APP_ID');
warnings.push('      - VITE_FIREBASE_MEASUREMENT_ID');
warnings.push('      - VITE_FIREBASE_VAPID_KEY');
warnings.push('   👉 After adding, click: Deploys > Trigger deploy > Deploy site');

// ============================================
// RESULTS SUMMARY
// ============================================
console.log('\n' + '='.repeat(60));
console.log('📊 DIAGNOSTIC RESULTS SUMMARY');
console.log('='.repeat(60));

if (passed.length > 0) {
    console.log('\n✅ PASSED CHECKS (' + passed.length + '):');
    passed.forEach(p => console.log(p));
}

if (warnings.length > 0) {
    console.log('\n⚠️ WARNINGS (' + warnings.length + '):');
    warnings.forEach(w => console.log(w));
}

if (issues.length > 0) {
    console.log('\n❌ ISSUES FOUND (' + issues.length + '):');
    issues.forEach(i => console.log(i));
}

console.log('\n' + '='.repeat(60));
console.log('🎯 NEXT STEPS:');
console.log('='.repeat(60));

if (issues.length === 0) {
    console.log('✅ No critical issues found in local files!');
    console.log('\n🔍 LIKELY CAUSES for Netlify showing 0:');
    console.log('   1. Missing Environment Variables in Netlify Dashboard (Step 9)');
    console.log('   2. Firebase Security Rules blocking read access (Step 7)');
    console.log('   3. Google Sheets → Firebase not synced (Step 8)');
    console.log('   4. Old/incorrect Apps Script URL (Step 3)');
} else {
    console.log('❌ Fix the issues above first, then:');
    console.log('   1. Run "npm run build" to rebuild');
    console.log('   2. Check Netlify Environment Variables');
    console.log('   3. Re-deploy on Netlify');
}

console.log('\n📝 Full diagnostic guide: DEPLOY_TO_NETLIFY.md');
console.log('📖 For detailed instructions: docs/GUIDE.md');
console.log('\n💡 Need help? Open Developer Console (F12) on Netlify site');
console.log('   and check for CORS errors or Firebase connection failures.');
console.log('\n✨ Diagnostic complete!\n');

// Exit with error code if issues found
if (issues.length > 0) {
    process.exit(1);
} else {
    process.exit(0);
}

import { execSync } from 'child_process';
import fs from 'fs';
import readline from 'readline';

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const runCommand = (cmd) => {
    try {
        return execSync(cmd, { stdio: 'inherit' });
    } catch (e) {
        console.error(`❌ Failed to run: ${cmd}`);
        return null;
    }
};

const runCommandWithOutput = (cmd) => {
    try {
        return execSync(cmd, { stdio: 'pipe' }).toString().trim();
    } catch (e) {
        console.error(`❌ Failed to run: ${cmd}`);
        return null;
    }
};

console.log("\n🚀 Starting Automated Firebase Setup...\n");

// 1. Check for firebase-tools
try {
    const version = runCommandWithOutput('npx firebase --version');
    console.log(`✅ Firebase Tools found (v${version})`);
} catch (e) {
    console.log("❌ Firebase Tools not found. Please run 'npm install -g firebase-tools' first.");
    process.exit(1);
}

// 2. Login
console.log("\n🔑 Checking Login Status...");
try {
    const user = runCommandWithOutput('npx firebase login:list');
    if (user.includes('No project active') || user.includes('not logged in')) {
        console.log("Please login to Firebase:");
        runCommand('npx firebase login');
    } else {
        console.log(`✅ Already logged in.`);
    }
} catch (e) { }

// 3. Project Selection
console.log("\n📁 Listing Projects...");
runCommand('npx firebase projects:list');

rl.question('\n👉 Enter the Project ID from the list above to use: ', (projectId) => {
    if (!projectId) {
        console.log("❌ No project ID entered.");
        process.exit(1);
    }

    console.log(`\n⚙️  Setting active project to: ${projectId}`);
    // runCommand(`npx firebase use ${projectId}`); // Optional now since we enforce it via flags

    // 4. Deploy Rules
    console.log("\n🛡️  Deploying Security Rules...");
    runCommand(`npx firebase deploy --only database --project ${projectId}`);

    // 5. Build & Deploy Hosting
    console.log("\n🏗️  Building Frontend...");
    runCommand('npm run build');

    console.log("\n🌍 Deploying Hosting...");
    runCommand(`npx firebase deploy --only hosting --project ${projectId}`);

    // 6. Get Config
    console.log("\n📥 Fetching Configuration...");
    // firebase apps:sdkconfig returns a code snippet, let's try to parse or just display

    try {
        const configOutput = runCommandWithOutput(`npx firebase apps:sdkconfig web --project ${projectId}`);
        console.log("\n✅ SETUP COMPLETE! \n\n📋 HERE ARE YOUR KEYS (Copy these to Google Sheets 'Settings'):\n");
        console.log("===============================================================");
        console.log(configOutput);
        console.log("===============================================================");
        console.log("\n⚠️  MANUAL STEPS REMAINING:");
        console.log("1. Go to Firebase Console -> Authentication -> Sign-in method.");
        console.log("2. Enable 'Phone' provider.");
        console.log("3. Copy the keys above to your Google Sheets 'Settings' tab.");
    } catch (e) {
        console.log("⚠️  Could not fetch SDK config automatically. Please check Firebase Console.");
    }

    rl.close();
});

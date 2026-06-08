require('dotenv').config();
const { MongoClient } = require('mongodb');

async function testConnection() {
    const uri = process.env.MONGODB_URI;
    
    if (!uri) {
        console.error('❌ שגיאה: MONGODB_URI לא מוגדר בקובץ .env בתיקיית ה-bridge.');
        process.exit(1);
    }

    console.log('⏳ מנסה להתחבר ל-MongoDB Atlas...');
    const client = new MongoClient(uri);

    try {
        await client.connect();
        console.log('✅ הצלחה! החיבור ל-MongoDB תקין.');
        
        const db = client.db();
        const collections = await db.listCollections().toArray();
        console.log(`📂 נמצאו ${collections.length} אוספים (Collections) בבסיס הנתונים.`);
        
        await client.close();
        console.log('🔌 החיבור נסגר בצורה תקינה.');
    } catch (err) {
        console.error('❌ כשל בחיבור ל-MongoDB:');
        console.error(err.message);
        process.exit(1);
    }
}

testConnection();

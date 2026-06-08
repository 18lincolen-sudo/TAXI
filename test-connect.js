const { MongoClient } = require('mongodb');
const uri = 'mongodb://taxi_admin:i1YJBQyWycnjoLEb@ac-glzeucy-shard-00-00.ifxfglx.mongodb.net:27017,ac-glzeucy-shard-00-01.ifxfglx.mongodb.net:27017,ac-glzeucy-shard-00-02.ifxfglx.mongodb.net:27017/whatsapp-session?authSource=admin&replicaSet=atlas-hdjze1-shard-0&tls=true&retryWrites=true&w=majority&appName=TAXI';
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
client.connect()
  .then(() => {
    console.log('CONNECTED');
    return client.close();
  })
  .catch(err => {
    console.error(err);
    process.exit(1);
  });

module.exports = class Database {
    constructor(config) {
        this.db = null;
        this.dbo = null;
        this.config = config;

        // Collection names
        this.coll = {
            displays: 'displays',
        };
    }

    async open() {
        const MongoClient = require('mongodb').MongoClient;
        this.db = await MongoClient.connect(this.config.url, {useNewUrlParser: true, useUnifiedTopology: true});
        this.dbo = await this.db.db(this.config.db_name);
    }

    async getResult() {
        return await this.dbo.collection(this.coll.displays).find().toArray();
    }

    async close() {
        this.db.close();
    }
}
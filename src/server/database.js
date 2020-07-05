module.exports = class Database {
    constructor(config) {
        this.db = null;
        this.dbo = null;
        this.config = config;
    }

    async open() {
        const MongoClient = require('mongodb').MongoClient;
        this.db = await MongoClient.connect(this.config.url, {useNewUrlParser: true, useUnifiedTopology: true});
        this.dbo = await this.db.db(this.config.db_name);
    }

    async getJoined(collection, lookup, lookup2 = false) {
        var look = [{ $lookup: lookup }];
        if (lookup2) look.push({ $lookup: lookup2 });
        return await this.dbo.collection(collection).aggregate(look).toArray();
    }

    async getSingle(collection, lookup) {
        return await this.dbo.collection(collection).findOne(lookup);
    }

    async getMultiple(collection, lookup = {}) {
        return await this.dbo.collection(collection).find(lookup).toArray();
    }

    async updateOneDoc(collection, lookup, update_data) {
        return await this.dbo.collection(collection).updateOne(lookup, { $set: update_data });
    }

    async insertOneDoc(collection, insert_data) {
        return await this.dbo.collection(collection).insertOne(insert_data);
    }

    async deleteDoc(collection, lookup) {
        return await this.dbo.collection(collection).deleteOne(lookup);
    }

    async close() {
        this.db.close();
    }

    parseObjectId(id_string) {
        var id_object = null;
        try {
            id_object = require('mongodb').ObjectId(id_string);
        } catch (e) {
            console.log('Cannot parse document id.', e.toString());
        }
        return id_object;
    }
}
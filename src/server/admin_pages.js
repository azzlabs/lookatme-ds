module.exports = class Admin {
    constructor(db) {
        this.db = db;
    }

    async dispatchPage(res, page, res_id = null) {
        const Helpers = require('./helpers.js');
        const help = new Helpers;

        switch (page) {
            case 'displays_list':
                res.render('template/backend', { viewname: 'backend_pages/' + page, options: { data: await this.getAllDisplays(), helpers: help } });
                break;
            case 'displays_edit':
                res.render('template/backend', { viewname: 'backend_pages/' + page, options: { data: await this.getDisplayById(res_id), helpers: help,
                    cha_select: help.makeSimpleObject(await this.getAllChannels(), '_id', 'cha_name') } });
                break;

            default: 
                res.status(404).render('template/backend', { viewname: '404_page', options: false });
                break;
        }
    }

    async getAllDisplays() {
        await this.db.open();
        const data = await this.db.getJoined('displays', {
            from: 'channels',
            localField: 'dis_cha_id',
            foreignField: '_id',
            as: 'dis_cha'
        });
        this.db.close();
        return data;
    }

    async getDisplayById(disp_id) {
        await this.db.open();
        const data = await this.db.getSingle('displays', { _id: this.db.parseObjectId(disp_id) });
        this.db.close();
        return data;
    }

    async getAllChannels() {
        await this.db.open();
        const data = await this.db.getMultiple('channels');
        this.db.close();
        return data;
    }
}
module.exports = class Admin {
    constructor(db, helpers) {
        this.db = db;
        this.helpers = helpers;
    }

    async dispatchPage() {
        const page = this.helpers.req.params.admin_page;
        switch (page) {
            case 'displays_list':
                this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione schermi', page_title_h1: 'Gestione schermi', 
                    data: await this.getAllDisplays() });
                break;
            case 'displays_edit':
                this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione schermi', page_title_h1: 'Gestione schermi', 
                    data: await this.getDisplayById(this.helpers.req.params.res_id), 
                    cha_select: this.helpers.makeSimpleObject(await this.getAllChannels(), '_id', 'cha_name') });
                break;

            default: 
                this.helpers.return404();
                break;
        }
    }

    async dispatchPost() {
        switch (this.helpers.req.params.admin_page) {
            case 'displays_edit':
                this.helpers.setFlash('flash_admin', { type: 'success', content: 'Updated successfully'});
                this.helpers.res.redirect('/admin/' + this.helpers.req.params.admin_page + '/' + this.helpers.req.body.display_update);
                break;

            default: 
                this.helpers.setFlash('flash_admin', { type: 'success', content: 'Updated successfully'});
            
                this.helpers.res.redirect('/admin/');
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
module.exports = class Admin {
    constructor(db, helpers) {
        this.db = db;
        this.helpers = helpers;
    }

    async dispatchPage() {
        const page = this.helpers.req.params.admin_page;
        var view_data = null;
        switch (page) {
            case 'displays_list':
                this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione schermi', page_title_h1: 'Gestione schermi', 
                    data: await this.getAllDisplays() });
                break;
            case 'displays_edit':
                view_data = await this.getDisplayById(this.helpers.req.params.res_id);
                if (view_data) {
                    this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione schermi', page_title_h1: 'Gestione schermi', 
                        data: view_data, cha_select: this.helpers.makeSimpleObject(await this.getAllChannels(), '_id', 'cha_name') });
                } else {
                    this.helpers.setFlash('flash_admin', { type: 'warning', content: 'Non ho trovato lo schermo richiesto.'});
                    this.helpers.res.redirect('/admin/displays_list');
                }
                break;
            case 'displays_new':
                this.helpers.resRender('backend_pages/displays_edit', { page_title: 'Gestione schermi', page_title_h1: 'Gestione schermi', 
                    mode_edit: false, cha_select: this.helpers.makeSimpleObject(await this.getAllChannels(), '_id', 'cha_name') });
                break;

            default: 
                this.helpers.return404();
                break;
        }
    }

    async dispatchPost() {
        switch (this.helpers.req.params.admin_page) {
            case 'displays_edit':
                const res = await this.updateDisplayById(this.helpers.req.body.dis_id, {
                    dis_name: this.helpers.req.body.dis_name,
                    dis_slug: this.helpers.req.body.dis_slug,
                    dis_height: this.helpers.req.body.dis_height,
                    dis_width: this.helpers.req.body.dis_width,
                    dis_cha_id: this.db.parseObjectId(this.helpers.req.body.dis_cha_id),
                    dis_update_time: this.helpers.req.body.dis_update_time,
                    dis_last_update: new Date(),
                });
                this.helpers.redirectAndFlash(res.result.nModified == 1 && res.result.ok == 1,
                    { content: 'Aggiornato con successo', redirect: '/admin/' + this.helpers.req.params.admin_page + '/' + this.helpers.req.body.dis_id },
                    { content: 'Errore nell\'aggiornamento. Nessuna modifica apportata.', redirect: '/admin/displays_list' }
                );
                break;

            default: 
                this.helpers.setFlash('flash_admin', { type: 'warning', content: 'Uhmmm, qualcosa è andato storto.'});
            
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

    async updateDisplayById(disp_id, update_data) {
        await this.db.open();
        const data = await this.db.updateOneDoc('displays', { _id: this.db.parseObjectId(disp_id) }, update_data);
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
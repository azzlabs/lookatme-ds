module.exports = class Admin {
    constructor(db, helpers) {
        this.db = db;
        this.helpers = helpers;
    }

    async dispatchPage() {
        const page = this.helpers.req.params.admin_page;
        var view_data = null;
        await this.db.open();
        switch (page) {
            case 'displays_list':
                this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione schermi', page_title_h1: 'Gestione schermi', 
                    data: await this.getAllDisplays() });
                break;
            case 'displays_edit':
                view_data = await this.db.getSingle('displays', { _id: this.db.parseObjectId(this.helpers.req.params.res_id) });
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
            case 'channels_list':
                this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione canali', page_title_h1: 'Gestione canali', 
                    data: await this.getAllChannels() });
                break;
            case 'channels_edit':
                view_data = await this.db.getSingle('channels', { _id: this.db.parseObjectId(this.helpers.req.params.res_id) });
                if (view_data) {
                    this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione canali', page_title_h1: 'Gestione canali', 
                        data: view_data });
                } else {
                    this.helpers.setFlash('flash_admin', { type: 'warning', content: 'Non ho trovato il canale richiesto.'});
                    this.helpers.res.redirect('/admin/channels_list');
                }
                break;
            case 'channels_new':
                this.helpers.resRender('backend_pages/channels_edit', { page_title: 'Gestione canali', page_title_h1: 'Gestione canali', 
                    mode_edit: false });
                break;
            case 'schedules_list':
                this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione programmazione', page_title_h1: 'Gestione programmazione', 
                    data: await this.getAllSchedules() });
                break;
            case 'schedules_edit':
                view_data = await this.db.getSingle('schedules', { _id: this.db.parseObjectId(this.helpers.req.params.res_id) });
                if (view_data) {
                    this.helpers.resRender('backend_pages/' + page, { page_title: 'Gestione programmazione', page_title_h1: 'Gestione programmazione', 
                        data: view_data, 
                        cha_select: this.helpers.makeSimpleObject(await this.getAllChannels(), '_id', 'cha_name'),
                        dis_select: this.helpers.makeSimpleObject(await this.getAllDisplays(), '_id', 'dis_name') });
                } else {
                    this.helpers.setFlash('flash_admin', { type: 'warning', content: 'Non ho trovato la programmazione richiesta.'});
                    this.helpers.res.redirect('/admin/schedules_list');
                }
                break;
            case 'schedules_new':
                this.helpers.resRender('backend_pages/schedules_edit', { page_title: 'Gestione programmazione', page_title_h1: 'Gestione programmazione', 
                    mode_edit: false, 
                    cha_select: this.helpers.makeSimpleObject(await this.getAllChannels(), '_id', 'cha_name'),
                    dis_select: this.helpers.makeSimpleObject(await this.getAllDisplays(), '_id', 'dis_name')  });
                break;

            default: 
                this.helpers.return404();
                break;
        }
        this.db.close();
    }

    async dispatchPost() {
        var res;
        await this.db.open();
        switch (this.helpers.req.params.admin_page) {
            case 'displays_edit':
                res = await this.db.updateOneDoc('displays', { _id: this.db.parseObjectId(this.helpers.req.body.dis_id) }, {
                    dis_name: this.helpers.req.body.dis_name,
                    dis_slug: this.helpers.req.body.dis_slug,
                    dis_height: this.helpers.req.body.dis_height,
                    dis_width: this.helpers.req.body.dis_width,
                    dis_cha_id: this.db.parseObjectId(this.helpers.req.body.dis_cha_id),
                    dis_update_time: this.helpers.req.body.dis_update_time,
                    dis_last_update: new Date()
                });
                this.helpers.redirectAndFlash(res.result.nModified == 1 && res.result.ok == 1,
                    { content: 'Aggiornato con successo', redirect: '/admin/' + this.helpers.req.params.admin_page + '/' + this.helpers.req.body.dis_id },
                    { content: 'Errore nell\'aggiornamento. Nessuna modifica apportata.', redirect: '/admin/displays_list' }
                );
                break;
            case 'displays_new':
                res = await this.db.insertOneDoc('displays', {
                    dis_name: this.helpers.req.body.dis_name,
                    dis_slug: this.helpers.req.body.dis_slug,
                    dis_height: this.helpers.req.body.dis_height,
                    dis_width: this.helpers.req.body.dis_width,
                    dis_cha_id: this.db.parseObjectId(this.helpers.req.body.dis_cha_id),
                    dis_update_time: this.helpers.req.body.dis_update_time,
                    dis_created_at: new Date(),
                    dis_last_update: new Date()
                });
                this.helpers.redirectAndFlash(res.result.n == 1 && res.result.ok == 1,
                    { content: 'Aggiunto con successo', redirect: '/admin/displays_edit/' + res.insertedId },
                    { content: 'Errore nell\'inserimento. Nessuna modifica apportata.', redirect: '/admin/displays_list' }
                );
                break;
            case 'displays_del':
                res = await this.db.deleteDoc('displays', { _id: this.db.parseObjectId(this.helpers.req.body.dis_id) });
                this.helpers.redirectAndFlash(res.result.n == 1 && res.result.ok == 1,
                    { content: 'Eliminato con successo', redirect: '/admin/displays_list' },
                    { content: 'Errore nell\'eliminazione. Nessuna modifica apportata.', redirect: '/admin/displays_list' }
                );
                break;

            case 'channels_edit':
                res = await this.db.updateOneDoc('channels', { _id: this.db.parseObjectId(this.helpers.req.body.cha_id) }, {
                    cha_name: this.helpers.req.body.cha_name,
                    cha_slug: this.helpers.req.body.cha_slug,
                    cha_next_sli_time: this.helpers.req.body.cha_next_sli_time,
                    cha_last_update: new Date()
                });
                this.helpers.redirectAndFlash(res.result.nModified == 1 && res.result.ok == 1,
                    { content: 'Aggiornato con successo', redirect: '/admin/' + this.helpers.req.params.admin_page + '/' + this.helpers.req.body.cha_id },
                    { content: 'Errore nell\'aggiornamento. Nessuna modifica apportata.', redirect: '/admin/channels_list' }
                );
                break;
            case 'channels_new':
                res = await this.db.insertOneDoc('channels', {
                    cha_name: this.helpers.req.body.cha_name,
                    cha_slug: this.helpers.req.body.cha_slug,
                    cha_next_sli_time: this.helpers.req.body.cha_next_sli_time,
                    cha_created_at: new Date(),
                    cha_last_update: new Date()
                });
                this.helpers.redirectAndFlash(res.result.n == 1 && res.result.ok == 1,
                    { content: 'Aggiunto con successo', redirect: '/admin/channels_edit/' + res.insertedId },
                    { content: 'Errore nell\'inserimento. Nessuna modifica apportata.', redirect: '/admin/channels_list' }
                );
                break;
            case 'channels_del':
                res = await this.db.deleteDoc('channels', { _id: this.db.parseObjectId(this.helpers.req.body.cha_id) });
                this.helpers.redirectAndFlash(res.result.n == 1 && res.result.ok == 1,
                    { content: 'Eliminato con successo', redirect: '/admin/channels_list' },
                    { content: 'Errore nell\'eliminazione. Nessuna modifica apportata.', redirect: '/admin/channels_list' }
                );
                break;

            case 'schedules_edit':
                res = await this.db.updateOneDoc('schedules', { _id: this.db.parseObjectId(this.helpers.req.body.sch_id) }, {
                    sch_name: this.helpers.req.body.sch_name,
                    sch_slug: this.helpers.req.body.sch_slug,
                    sch_cha_id: this.db.parseObjectId(this.helpers.req.body.sch_cha_id),
                    sch_dis_id: this.db.parseObjectId(this.helpers.req.body.sch_dis_id),
                    sch_from: new Date(this.helpers.req.body.sch_from.substr(3, 2) + '/' 
                                    + this.helpers.req.body.sch_from.substr(0, 2) + '/' 
                                    + this.helpers.req.body.sch_from.substr(6)),
                    sch_to: new Date(this.helpers.req.body.sch_to.substr(3, 2) + '/' 
                                    + this.helpers.req.body.sch_to.substr(0, 2) + '/' 
                                    + this.helpers.req.body.sch_to.substr(6)),
                    sch_last_update: new Date()
                });
                this.helpers.redirectAndFlash(res.result.nModified == 1 && res.result.ok == 1,
                    { content: 'Aggiornato con successo', redirect: '/admin/' + this.helpers.req.params.admin_page + '/' + this.helpers.req.body.sch_id },
                    { content: 'Errore nell\'aggiornamento. Nessuna modifica apportata.', redirect: '/admin/schedules_list' }
                );
                break;
            case 'schedules_new':
                res = await this.db.insertOneDoc('schedules', {
                    sch_name: this.helpers.req.body.sch_name,
                    sch_slug: this.helpers.req.body.sch_slug,
                    sch_cha_id: this.db.parseObjectId(this.helpers.req.body.sch_cha_id),
                    sch_dis_id: this.db.parseObjectId(this.helpers.req.body.sch_dis_id),
                    sch_from: new Date(this.helpers.req.body.sch_from.substr(3, 2) + '/' 
                                    + this.helpers.req.body.sch_from.substr(0, 2) + '/' 
                                    + this.helpers.req.body.sch_from.substr(6)),
                    sch_to: new Date(this.helpers.req.body.sch_to.substr(3, 2) + '/' 
                                    + this.helpers.req.body.sch_to.substr(0, 2) + '/' 
                                    + this.helpers.req.body.sch_to.substr(6)),
                    sch_created_at: new Date(),
                    sch_last_update: new Date()
                });
                this.helpers.redirectAndFlash(res.result.n == 1 && res.result.ok == 1,
                    { content: 'Aggiunto con successo', redirect: '/admin/schedules_edit/' + res.insertedId },
                    { content: 'Errore nell\'inserimento. Nessuna modifica apportata.', redirect: '/admin/schedules_list' }
                );
                break;
            case 'schedules_del':
                res = await this.db.deleteDoc('schedules', { _id: this.db.parseObjectId(this.helpers.req.body.sch_id) });
                this.helpers.redirectAndFlash(res.result.n == 1 && res.result.ok == 1,
                    { content: 'Eliminato con successo', redirect: '/admin/schedules_list' },
                    { content: 'Errore nell\'eliminazione. Nessuna modifica apportata.', redirect: '/admin/schedules_list' }
                );
                break;

            default: 
                this.helpers.setFlash('flash_admin', { type: 'warning', content: 'Uhmmm, qualcosa è andato storto.'});
                this.helpers.res.redirect('/admin/');
                break;
        }
        this.db.close();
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

    async getAllSchedules() {
        await this.db.open();
        const data = await this.db.getJoined('schedules', {
            from: 'channels',
            localField: 'sch_cha_id',
            foreignField: '_id',
            as: 'sch_cha'
        }, {
            from: 'displays',
            localField: 'sch_dis_id',
            foreignField: '_id',
            as: 'sch_dis'
        });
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
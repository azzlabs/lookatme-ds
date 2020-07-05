module.exports = class Helpers {
    constructor(req = null, res = null) {
        this.req = req;
        this.res = res;
    }

    createTableRow(cells) {
        var row_str = '';
        cells.forEach(cell => { row_str += '<td>' + cell + '</td>'; });
        return row_str;
    }

    makeSimpleObject(complex_obj, key_field, val_field) {
        var simple_obj = {};
        complex_obj.forEach(elem => { simple_obj[elem[key_field]] = elem[val_field]; });
        return simple_obj;
    }

    setFlash(name, value) {
        if (typeof this.req.session.flashes === 'undefined') this.req.session.flashes = {};
        if (!Array.isArray(this.req.session.flashes[name])) this.req.session.flashes[name] = [];
        this.req.session.flashes[name].push(value);
        return this.req.session.flashes[name];
    }

    getFlash(name, del = true) {
        if (typeof this.req.session.flashes !== 'undefined' && typeof this.req.session.flashes[name] !== 'undefined') {
            const flash = this.req.session.flashes[name];
            if (del) this.req.session.flashes[name] = [];
            return flash;
        } else return false;
    }

    return404(view = '404_page', options = { page_title: 'Pagina non trovata' }, template = 'template/backend') {
        options.helpers = this;
        this.res.status(404).render(template, { viewname: view, options: options });
    }

    resRender(view, options, template = 'template/backend') {
        options.helpers = this;
        this.res.render(template, { viewname: view, options: options });
    }

    redirectAndFlash(cond, on_success, on_fail) {
        if (cond) {
            if (!on_success.hasOwnProperty('type')) on_success.type = 'success';
            if (!on_success.hasOwnProperty('content')) on_success.content = 'Successo';
            if (!on_success.hasOwnProperty('redirect')) on_success.redirect = '/';
            this.setFlash('flash_admin', on_success);
            this.res.redirect(on_success.redirect);
        } else {
            if (!on_fail.hasOwnProperty('type')) on_fail.type = 'danger';
            if (!on_fail.hasOwnProperty('content')) on_fail.content = 'Errore';
            if (!on_fail.hasOwnProperty('redirect')) on_fail.redirect = '/';
            this.setFlash('flash_admin', on_fail);
            this.res.redirect(on_fail.redirect);
        }
    }

    formatDate(date, cc = 'it', format = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) {
        return Intl.DateTimeFormat(cc, format).format(date);
    }
}
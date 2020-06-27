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
        this.req.session.flashes[name] = value;
        return this.req.session.flashes[name];
    }

    getFlash(name, del = true) {
        if (typeof this.req.session.flashes !== 'undefined' && typeof this.req.session.flashes[name] !== 'undefined') {
            const flash = this.req.session.flashes[name];
            if (del) this.req.session.flashes[name] = false;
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
}
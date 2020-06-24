module.exports = class Helpers {
    constructor() { }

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
}
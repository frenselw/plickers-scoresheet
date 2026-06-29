const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

function stubElement() {
    return {
        addEventListener() {},
        append() {},
        appendChild() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
        classList: {
            add() {},
            remove() {},
            contains() { return false; }
        },
        style: {},
        children: []
    };
}

const context = {
    console,
    setTimeout,
    confirm() { return true; },
    localStorage: { setItem() {} },
    Papa: { parse() {} },
    XLSX: {},
    document: {
        body: stubElement(),
        addEventListener() {},
        createElement: stubElement,
        getElementById() { return stubElement(); },
        querySelector() { return null; },
        querySelectorAll() { return []; }
    }
};

vm.createContext(context);
vm.runInContext(fs.readFileSync('js/app.js', 'utf8'), context);

assert.strictEqual(
    context.escapeHtml('<img src=x onerror=alert(1)>&"\''),
    '&lt;img src=x onerror=alert(1)&gt;&amp;&quot;&#39;'
);
assert.notStrictEqual(
    context.getFileKey({ name: 'scores.csv', size: 100, lastModified: 1 }),
    context.getFileKey({ name: 'scores.csv', size: 200, lastModified: 1 })
);
assert.strictEqual(context.escapeSpreadsheetFormula('=SUM(1,1)'), "'=SUM(1,1)");
assert.strictEqual(context.escapeSpreadsheetFormula(' normal'), ' normal');
assert.strictEqual(context.escapeSpreadsheetFormula(42), 42);
assert.strictEqual(context.formatClipboardCell('Alice\t=HYPERLINK("x")'), 'Alice =HYPERLINK("x")');
assert.strictEqual(context.formatClipboardCell('\n=SUM(1,1)'), "' =SUM(1,1)");
assert.strictEqual(context.safeFileName('../bad:name\u202e.csv'), '.._bad_name_.csv');

console.log('app smoke checks passed');

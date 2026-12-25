// node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dir = path.join(__dirname, '../src/stream-ui');
const read = file => fs.readFileSync(path.join(dir, file), 'utf-8');
// the scripts are made for <script> tags and export nothing
const {Start, Event} = vm.runInNewContext(read('js/models.js') + '; ({Start, Event})');

const heat = {_id: 'h', event: 5, number: 2, start_at: '2026-01-01T10:00:00Z', finished_at: '0001-01-01T00:00:00Z'};

test('a start without any time: the API leaves out results', () => {
    const start = new Start({_id: '1', lane: 1, heat});
    assert.strictEqual(start.getMostRecentResult(), undefined);
    assert.strictEqual(start.getFinalResult(), undefined);
});

test('the newest result counts, the final one is the last livetiming result', () => {
    const start = new Start({_id: '1', lane: 1, heat, results: [
        {time: 1, result_type: 'livetiming_result', added_at: '2026-01-01T10:01:00Z'},
        {time: 2, result_type: 'livetiming_result', added_at: '2026-01-01T10:02:00Z'},
        {time: 3, result_type: 'result_list', added_at: '2026-01-01T10:03:00Z'},
        {time: 4, result_type: 'registration', added_at: '2026-01-01T09:00:00Z'},
    ]});
    assert.strictEqual(start.getMostRecentResult().time, 3);
    assert.strictEqual(start.getFinalResult().time, 2);
});

test('an event without style and final', () => {
    const event = new Event({number: 1, distance: 50, gender: 'FEMALE'});
    assert.strictEqual(event.style.getName(), 'Schwimmen');
    assert.strictEqual(event.getGender(), 'weiblich');
});

test('all scripts of the pages can be parsed, and texts are not inserted as HTML', () => {
    for (const file of fs.readdirSync(path.join(dir, 'js')).filter(f => !f.startsWith('jquery'))) new vm.Script(read('js/' + file));
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.html'))) {
        for (const [, code] of read(file).matchAll(/<script>([\s\S]*?)<\/script>/g)) {
            new vm.Script(code, {filename: file});
            assert.doesNotMatch(code, /\.html\(./, file);
        }
    }
});

#!/usr/bin/python3
# encoding: utf-8
"""Log a search made in Alfred under a row in today's day in Aleph.

An Alfred workflow's Run Script step (backlog #66), for Aleph's local API
(Settings > Connections, off until you turn it on: turning it on is your
approval of what a script writes). Each run finds the row named by
`heading` among today's rows, makes it at the end of today when today has
none, and adds the search under it, last.

Set up, in Alfred:
1. In Aleph, Settings > Connections: turn on the local API, and copy its
   token.
2. In the workflow, add a Run Script step: Language /usr/bin/python3, with
   input as argv, and paste this file as its script.
3. In the workflow's Environment Variables, set
     ALEPH_TOKEN  the token from step 1
     heading      the row the searches go under
   and, only when Settings names a port other than 7316,
     ALEPH_API    http://127.0.0.1:<port>
The search comes as the step's input, or in the variable `entry`. The step
hands it on unchanged, so the steps after it see the search as before.

Aleph has to be running with the API on. When it can't be reached, the
search waits in a file in the workflow's cache folder and is added before
the next one that reaches it, so none is lost. Each write is named Alfred
in Aleph's undo and History.
"""

import json
import os
import re
import sys
import urllib.error
import urllib.request

API = os.environ.get('ALEPH_API', 'http://127.0.0.1:7316').rstrip('/')
TOKEN = os.environ.get('ALEPH_TOKEN', '')
HEADING = os.environ.get('heading', '').strip()
CACHE = os.environ.get('alfred_workflow_cache') or os.path.expanduser('~/Library/Caches/aleph-alfred')
WAITING = os.path.join(CACHE, 'searches-waiting.txt')


def call(tool, args):
    """One tool of the API, its answer read as JSON."""
    request = urllib.request.Request(
        f'{API}/tools/{tool}',
        data=json.dumps(args).encode('utf-8'),
        headers={'Authorization': f'Bearer {TOKEN}', 'Content-Type': 'application/json', 'X-Aleph-App': 'Alfred'},
        method='POST',
    )
    with urllib.request.urlopen(request, timeout=10) as reply:
        return json.loads(json.loads(reply.read().decode('utf-8'))['text'])


def one_line(text):
    """The search as one row's text: on one line, and a [[ kept as typed, never read as a link."""
    return ' '.join(text.split()).replace('[[', '[​[')


def shown(text):
    """A row's text as Aleph shows it: each link to a node as its label."""
    return re.sub(r'\[\[id:[^\]]*\]\[(.*?)\]\]', r'\1', text).replace('\u200b', '').strip()


def heading_row():
    """The id of today's row named `heading`, made at the end of today when there is none."""
    def find():
        rows = call('today', {}).get('rows', [])
        return next((r['id'] for r in rows if shown(r.get('text', '')) == HEADING), None)

    found = find()
    if found is not None:
        return found
    call('add_nodes', {'parent': 'today', 'nodes': [{'text': HEADING}]})
    # Read again: two runs at once may each have made one, and both then
    # write under the first.
    return find()


def waiting():
    try:
        with open(WAITING, encoding='utf-8') as f:
            return [line.rstrip('\n') for line in f if line.strip()]
    except FileNotFoundError:
        return []


def keep(searches):
    os.makedirs(CACHE, exist_ok=True)
    with open(WAITING, 'w', encoding='utf-8') as f:
        f.writelines(f'{s}\n' for s in searches)


def main():
    entry = os.environ.get('entry') or (sys.argv[1] if len(sys.argv) > 1 else '')
    searches = waiting() + ([one_line(entry)] if entry.strip() else [])
    if searches and HEADING:
        try:
            parent = heading_row()
            call('add_nodes', {'parent': parent, 'nodes': [{'text': s} for s in searches]})
            searches = []
        except (urllib.error.URLError, OSError, KeyError, ValueError) as e:
            print(f'Aleph: {e}', file=sys.stderr)
        keep(searches)
    sys.stdout.write(entry)


if __name__ == '__main__':
    main()

# The titles' face for the phone (design-system D141,
# docs/plans/serif-titles.md): Source Serif 4 at the desktop title's
# settings, 600 with its optical size pinned at 18, cut from Adobe's
# variable fonts into two static fonts, upright and italic, so a SwiftUI
# `Font.custom` names it as it names Geist's instances. A cut font is a
# Modified Version under the OFL, which keeps the name "Source" for Adobe's
# own (the Reserved Font Name), so it is named "Aleph Title"; its
# copyright line and the licence (`Fonts/SourceSerif4-OFL.txt`) stay.
#
# Run with fontTools and brotli (`pip install fonttools brotli`), on the
# variable fonts from Adobe's `source-serif` npm package (4.5.1,
# `WOFF2/VAR/SourceSerif4Variable-{Roman,Italic}.ttf.woff2`):
#   python3 title-font.py <Roman.ttf.woff2> <Italic.ttf.woff2> <Fonts dir>

import os
import sys

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FAMILY = 'Aleph Title'
WEIGHT = 600
OPSZ = 18


def cut(source: str, out_dir: str, italic: bool) -> None:
    style = 'SemiBold Italic' if italic else 'SemiBold'
    ps = 'AlephTitle-SemiBoldItalic' if italic else 'AlephTitle-SemiBold'
    font = TTFont(source)
    font.flavor = None
    face = instantiateVariableFont(font, {'wght': WEIGHT, 'opsz': OPSZ})
    names = face['name']
    for nid in (1, 2, 3, 4, 6, 16, 17, 21, 22, 25):
        names.removeNames(nameID=nid)
    for nid, value in [
        (1, FAMILY), (2, 'Italic' if italic else 'Regular'), (3, f'1.000;{ps}'),
        (4, f'{FAMILY} {style}'), (6, ps), (16, FAMILY), (17, style),
    ]:
        names.setName(value, nid, 3, 1, 0x409)
        names.setName(value, nid, 1, 0, 0)
    face['OS/2'].usWeightClass = WEIGHT
    face['OS/2'].fsSelection = (face['OS/2'].fsSelection & ~(1 | 32 | 64)) | (1 if italic else 0)
    face['head'].macStyle = 2 if italic else 0
    if 'STAT' in face:
        del face['STAT']
    face.save(os.path.join(out_dir, f'{ps}.ttf'))


if __name__ == '__main__':
    roman, italic, out = sys.argv[1:4]
    cut(roman, out, italic=False)
    cut(italic, out, italic=True)

"""Build local WOFF2s with complete coverage of the bundled place names."""
import json
import re
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.subset import Options, Subsetter
from fontTools.varLib.instancer import instantiateVariableFont

nodes = json.loads(Path('public/data/china.json').read_text())['nodes']
interface = ''.join(path.read_text() for path in [Path('src/language.ts'), Path('src/atlases/china.ts')])
ui = set(re.findall('[\u3400-\u9fff，。、“”「」（）]',interface))
letters = set('中国省市县州区台湾澳门香港南海东海黄海渤海太平洋东南西北')
for node in nodes:
    letters.update(node['name'])
    for alias in node.get('aliases',[]):
        letters.update(re.findall('[\u3400-\u9fff]',alias))
large = set(''.join(n['name'] for n in nodes if 'bounds' in n))
traditional = set(''.join(n['names']['zh-TW'] for n in nodes))
traditional_large = set(''.join(n['names']['zh-TW'] for n in nodes if 'bounds' in n))
latin = set(range(32,256)) | set(range(0x2000,0x2070)) | {0x2212,0x2713,0x2190,0x2192}

def save(name, chars, axes, extras=()):
    font = TTFont(f'.work/data/{name}.ttf')
    missing = set(map(ord,chars)) - set(font.getBestCmap())
    assert not missing, (name, ''.join(map(chr,missing)))
    options = Options()
    options.layout_features = ['kern','liga','locl','ccmp','tnum','lnum','pnum']
    cutter = Subsetter(options=options)
    cutter.populate(unicodes=set(map(ord,chars))|set(extras))
    cutter.subset(font)
    font=instantiateVariableFont(font,axes,inplace=True)
    font.flavor='woff2'
    font.save(f'public/fonts/{name}.woff2')
    print(name,len(font.getBestCmap()))

save('newsreader', '', {'opsz':34,'wght':550},latin)
save('newsreader-italic','', {'opsz':34,'wght':500},latin)
save('dmsans','',{'opsz':14,'wght':(400,700)},latin)
save('notosanssc',letters|ui,{'wght':530})
save('notoserifsc',large | set('地区城市搜索结果关于地图导出'),{'wght':650})
# UI sources contain both scripts. Include every supported UI character, and
# strictly require coverage of all Traditional place names.
tc_map = TTFont('.work/data/notosanstc.ttf').getBestCmap()
save('notosanstc',traditional|{ch for ch in ui if ord(ch) in tc_map},{'wght':530})
save('notoseriftc',traditional_large | set('地區城市搜尋結果關於地圖匯出'),{'wght':650})

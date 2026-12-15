// Deliberately reuses the same local IDs as the first atlas, with one more level.
export function sampleAtlas(id = 'sample') {
  return {
    id, rootId:id+':root', locale:'en', projection:'Cartesian fixture',
    nodes:[
      { id:id+':root', name:'Atlas', point:[50,50], bounds:[0,0,100,100] },
      { id:id+':44', parentId:id+':root', name:'A', point:[38,48], bounds:[0,0,75,100], geometry:'M0 0H75V100H0Z' },
      { id:id+':35', parentId:id+':root', name:'B', point:[86,54], bounds:[75,0,100,100], geometry:'M75 0H100V100H75Z' },
      { id:id+':44:4401', parentId:id+':44', name:'C', point:[18,30], bounds:[0,0,36,60], geometry:'M0 0H36V60H0Z' },
      { id:id+':44:4401:o', parentId:id+':44:4401', name:'D', point:[22,27] },
    ],
    levels:[{singular:'country',plural:'countries'},{singular:'district',plural:'districts'},{singular:'place',plural:'places'}],
    layers:{}, labelPolicy:{placeFont:'serif',cityFont:'sans-serif'},
    notes:'Test only',creditLine:'Test dataset',sources:[],filename:'fixture.png',
  }
}

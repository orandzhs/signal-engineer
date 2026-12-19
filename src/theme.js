// Gruvbox bright accents, with the existing neutral option retained.
export const ACCENTS = [
  {id:'white',name:'Нейтральный',color:'#e8edf2'},
  {id:'yellow',name:'Жёлтый',color:'#fabd2f'},
  {id:'orange',name:'Оранжевый',color:'#fe8019'},
  {id:'red',name:'Красный',color:'#fb4934'},
  {id:'green',name:'Зелёный',color:'#b8bb26'},
  {id:'aqua',name:'Аква',color:'#8ec07c'},
  {id:'blue',name:'Синий',color:'#83a598'},
  {id:'purple',name:'Фиолетовый',color:'#d3869b'},
];
export function accentById(id) { return ACCENTS.find(a=>a.id===id)||ACCENTS.find(a=>a.id==='orange'); }
export function applyAccentTokens(element,id) {
  const {color}=accentById(id);
  element.style.setProperty('--accent',color);
  element.style.setProperty('--accent-hi',color);
  element.style.setProperty('--accent-soft',color+'1f');
  element.style.setProperty('--blue',color);
  element.style.setProperty('--cyan',color);
}

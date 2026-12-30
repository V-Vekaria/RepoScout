// Small pixel sprites for navigation, matching the landscape.
(function(){
'use strict';
const palette={m:'#8befb8',g:'#3fad85',h:'#1e6a62',b:'#092022',c:'#c2dbd5',w:'#eefff5',y:'#ffe8a4',o:'#ffbb64',r:'#db7549',a:'#b3a1ff',p:'#816cc8',d:'#504588',l:'#ded5ff'};
const pixels={
 brand:[
 '....mmm.......mmm....',
 '...mmmmm.....mmmmm...',
 '...mmgmm.....mmgmm...',
 '..mmmgmmm...mmmgmmm..',
 '..mmmgmmmmmmmmmgmmm..',
 '.mmmmmmmmmmmmmmmmmmm.',
 '.mmmmmmmmm.mmmmmmmmm.',
 '..gggggg.....gggggg..',
 '.gmmmmmmg...gmmmmmmg.',
 'gmmmbbbmmg.gmmmbbbmmg',
 'gmmwwbbbmg.gmmwwbbbmg',
 'gmmwbbbbmg.gmmwbbbbmg',
 'gmmbbbbbmg.gmmbbbbbmg',
 '.gmmbbbmg...gmmbbbmg.',
 '..gmmmmg.....gmmmmg..',
 '...gggg.......gggg...'],
 compass:[
 '........mmmm........',
 '......mmggggmm......',
 '....mmggggggggmm....',
 '...mgggbbbmbbbggm...',
 '..mggbbhhhhhhbbggm..',
 '..mgbbhhhhhhhhwbgm..',
 '.mgbbhhhhhhhwwwbbgm.',
 '.mgbhhhhhhwwwmhhbgm.',
 '.mgbhhhhwwwmmhhhbgm.',
 '.mgbmhhhwwgghhhmbgm.',
 '.mgbhhhgggghhhhhbgm.',
 '.mgbhhgggghhhhhhbgm.',
 '.mgbbgggghhhhhhbbgm.',
 '..mgbgghhhhhhhbbgm..',
 '..mggbbhhhmhhhbgmm..',
 '...mgggbbbbbbbggm...',
 '....gmggggggggmg....',
 '......gmmmmmmg......',
 '........gggg........'],
 folders:[
 '....................',
 '...yyyyyy...........',
 '..yooooooy..........',
 '..yoooooooyyyyyyyy..',
 '..yooooooooooooooy..',
 '..yooooooooooooooy..',
 '..yrrrrrrrrrrrrrry..',
 '..yrryyyyyyyyyyyyyyy',
 '..yryooooooooooooooy',
 '..yryoooooooooooooy.',
 '..ryooooooooooooooy.',
 '..ryoooooooooooooy..',
 '..yooooooooooooooy..',
 '..yoooooooooooooy...',
 '.yooooooooooooooy...',
 '.yoooooooooooooy....',
 '.rrrrrrrrrrrrrrr....'],
 game:[
 '....................',
 '.........plll.......',
 '.........p..........',
 '...llllllplllllll...',
 '..laaaaaaaaaaaaaal..',
 '..laaaddaaaaaaaaal..',
 '.laaaaddaaaaaawwaaL.',
 '.laaddddddaawwaaaal.',
 'laaaaaddaaaaaaaaaaal',
 'laaaaaddaaaaaaaaaaal',
 'laaaaaaappppaaaaaaal',
 'laaaaappddddppaaaaal',
 'laaaapd......dpaaaal',
 'laaapd........dpaaal',
 '.pppd..........dppp.',
 '..dd............dd..'],
 bookmark:['..cccccccc..','..c......c..','..c......c..','..c......c..','..c......c..','..c......c..','..c..cc..c..','..c.c..c.c..','..cc....cc..','..c......c..'],
 filled:['..mmmmmmmm..','..mmmmmmmm..','..mmmmmmmm..','..mmmmmmmm..','..mmmmmmmm..','..mmmmmmmm..','..mmmmmmmm..','..mmm..mmm..','..mm....mm..','..m......m..'],
 person:['....cccc....','...c....c...','...c....c...','...c....c...','....cccc....','............','...cccccc...','..c......c..','.c........c.','.c........c.'],
 repo:['..cccccccc..','.c.......c..','.c.c.....c..','.c.......c..','.c.......c..','.c.......c..','.ccccccccc..','.c.......c..','..cccccccc..','....cc......'],
 github:['..c......c..','..cccccccc..','.cccccccccc.','.cccccccccc.','.cccccccccc.','..cccccccc..','....cccc....','c...cccc....','.ccccccc....','....cccc....']
};
function pixel(canvas,name) {
  const rows=pixels[name],ctx=canvas.getContext('2d');
  const dx=Math.floor((canvas.width-rows[0].length)/2),dy=Math.floor((canvas.height-rows.length)/2);
  rows.forEach((row,y)=>[...row].forEach((key,x)=>{
    if(!palette[key.toLowerCase()])return;
    ctx.fillStyle=palette[key.toLowerCase()]; ctx.fillRect(dx+x,dy+y,1,1);
  }));
}
function icon(name) {
  const c=document.createElement('canvas');
  c.width=12;c.height=12;c.setAttribute('aria-hidden','true');pixel(c,name);return c;
}
document.querySelectorAll('[data-pixel]').forEach(c=>pixel(c,c.dataset.pixel));
document.querySelectorAll('[data-icon]').forEach(n=>n.append(icon(n.dataset.icon)));
document.querySelector('link[rel=icon]').href=document.querySelector('[data-pixel=brand]').toDataURL();
window.scoutIcon=icon;
})();

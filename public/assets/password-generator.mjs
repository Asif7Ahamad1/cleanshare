export const PASSWORD_ALPHABET='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
// Compact, fixed local list. Each draw is independent and uniform, including repeats.
// Default ten words at >=256 choices each provide >=80 bits of selection entropy.
export const PASSPHRASE_WORDS=Object.freeze(`
acorn amber angel apple apron arctic arrow atlas autumn badge bamboo basin beach beacon berry birch
bison blade block bloom bluff board blossom bolt bonbon booth branch brass bread breeze brick brook
brush bubble bucket button cabin cable cactus candle canyon cedar chalk charm cherry chest china circle
citrus clay cloud clover coast cocoa comet copper coral crane creek crown crystal cube daisy dawn
delta depot desert dew diamond dice diner dish dock dome dough dove drift dune eagle earth
ember elm era etch fern field finch firefly flame flash flint float flour flute foam folio
forest forge fossil frame frost fruit galaxy garden garnet gate gecko gem ginger glade glass globe
glove glow gold goose grain grape grass grove harbor hazel heart hedge herb hexagon hill hive
honey horn horse hotel house hush icicle ibis ivory jade jelly jet jewel jigsaw jolly juice
kettle kite kiwi knoll lagoon lamp lantern latch leaf lemon lens lilac lily lime linen lion
lodge lotus lunar mango maple marble marsh mason melon mint mirror mist mocha moon moss mound
mural museum nectar needle neon nest nickel night noble north nutmeg oak oasis ocean olive onyx
opal orchid otter oven owl paddle palm paper peach pearl pebble pecan petal pine plum pocket
pond porch prism puzzle quartz quilt rabbit radar rain raven reef reed relay ribbon ridge river
robin rock rose ruby sail sand satin scale scarf scene scout seed shade shell shore silver
slate snow soap solar song spark spear spice sprig spring spruce star stone storm stream stump
sugar summit swirl table tango teal teapot terra thyme tide tile toast token torch tower trail
tulip tune twine valley vase velvet violet vista wagon walnut wave wheat willow wind winter wren
yarn yeast zebra zinc
`.trim().split(/\s+/).filter(w=>w.length<=7));
function randomIndex(n){
 if(!Number.isSafeInteger(n)||n<1||n>0x100000000||!globalThis.crypto?.getRandomValues)throw Error('Secure randomness is unavailable.');
 const ceiling=Math.floor(0x100000000/n)*n,r=new Uint32Array(1);
 do{crypto.getRandomValues(r)}while(r[0]>=ceiling);
 const out=r[0]%n;r.fill(0);return out;
}
export function generatePassword(length=24){
 if(!Number.isSafeInteger(length)||length<16||length>80)throw Error('Password length must be 16–80 characters.');
 return Array.from({length},()=>PASSWORD_ALPHABET[randomIndex(PASSWORD_ALPHABET.length)]).join('');
}
export function generatePassphrase(count=10){
 if(!Number.isSafeInteger(count)||count<8||count>10)throw Error('Passphrase length must be 8–10 words.');
 if(PASSPHRASE_WORDS.length<256||new Set(PASSPHRASE_WORDS).size!==PASSPHRASE_WORDS.length)throw Error('Invalid local passphrase dictionary.');
 return Array.from({length:count},()=>PASSPHRASE_WORDS[randomIndex(PASSPHRASE_WORDS.length)]).join('-');
}
// UI helper is intentionally transient and only writes to existing password inputs.
export function installPasswordGenerator({container,password,repeat,available=()=>true}){
 const $=n=>container.querySelector('[data-generator="'+n+'"]'),message=$('message');
 function hide(){password.type='password';repeat.type='password';$('show').checked=false;message.textContent='';}
 function use(create){if(!available()||password.disabled||repeat.disabled)return;try{const value=create();password.value=value;repeat.value=value;password.dispatchEvent(new Event('input'));repeat.dispatchEvent(new Event('input'));message.textContent='Generated locally. Reveal or copy and save it somewhere trusted before locking.';}catch(e){message.textContent=e.message;}}
 $('password').onclick=()=>use(generatePassword);$('phrase').onclick=()=>use(generatePassphrase);
 $('show').onchange=()=>{if($('show').checked&&available()&&!password.disabled){password.type='text';repeat.type='text';}else hide();};
 $('copy').onclick=async()=>{if(!available()||password.disabled||!password.value){message.textContent='Enter or generate a password first.';return;}try{await navigator.clipboard.writeText(password.value);message.textContent='Copied. Clipboard history is controlled by your device.';}catch{message.textContent='Clipboard unavailable; reveal and copy manually.';}};
 return {hide,update(){container.hidden=!available();for(const k of ['password','phrase','show','copy'])$(k).disabled=!available()||password.disabled||repeat.disabled;if(!available()||password.disabled||!password.value)hide();}};
}

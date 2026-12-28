export const PROTECTED_PDF_MAX=32*1024*1024;
export function validatePDFPassword(password,repeat){
 if(typeof password!=='string'||password.length<12||password.length>80||!/^[\x21-\x7e][\x20-\x7e]*[\x21-\x7e]$/.test(password))throw Error('Use 12–80 printable English letters, numbers or symbols, with no leading or trailing spaces.');
 if(password!==repeat)throw Error('Passwords do not match.');
 return password;
}
export function assertAES6(d){
 const expected={V:5,R:6,Length:256,Filter:'/Standard',StmF:'/StdCF',StrF:'/StdCF',CFM:'/AESV3',AuthEvent:'/DocOpen',CFLength:32,EncryptMetadata:true,UE:32,OE:32,U:48,O:48,Perms:16};
 if(!d||Object.entries(expected).some(([k,v])=>d[k]!==v))throw Error('Encrypted PDF does not meet required AES-256 revision 6 settings. No file produced.');
 return true;
}

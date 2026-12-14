import {vi} from 'vitest';
Object.defineProperty(window,'matchMedia',{writable:true,value:vi.fn(()=>({matches:false,addEventListener(){},removeEventListener(){}}))});
globalThis.ResizeObserver=class {observe(){} unobserve(){} disconnect(){}};
HTMLElement.prototype.scrollIntoView=()=>{};

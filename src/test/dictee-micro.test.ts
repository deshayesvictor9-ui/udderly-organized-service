import { afterEach, expect, it, vi } from 'vitest';
import { demarrerEnregistrement } from '@/lib/dictee';
afterEach(()=>vi.unstubAllGlobals());
it('coupe le flux qui arrive après fermeture pendant l’autorisation',async()=>{
 let autoriser!: (v: unknown)=>void;
 const stop=vi.fn();
 vi.stubGlobal('MediaRecorder',class {});
 vi.stubGlobal('navigator',{mediaDevices:{getUserMedia:()=>new Promise(resolve=>{autoriser=resolve;})}});
 const controle=new AbortController();
 const attente=demarrerEnregistrement(controle.signal);
 controle.abort();
 autoriser({getTracks:()=>[{stop}]});
 await expect(attente).rejects.toThrow('annulé');
 expect(stop).toHaveBeenCalledOnce();
});

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
const etat=vi.hoisted(()=>({charger:vi.fn(),regler:vi.fn().mockResolvedValue({ok:true}),transferer:vi.fn().mockResolvedValue({ok:true})}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock('@/lib/relais.functions',()=>({chargerRelais:etat.charger,transfererAppelsAstreinte:etat.transferer,forcerBasculeRelais:vi.fn(),reglerRelais:etat.regler,testerRelaisAstreinte:vi.fn(),chargerJournalRelais:vi.fn().mockResolvedValue({ok:true,actif:true,lignes:[]})}));
vi.mock('@/lib/store',()=>({useStore:()=>({profil:{id:'v',concessionId:'c'}})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
import { CarteTransfert, CarteRelais } from '@/components/relais-astreinte';
afterEach(cleanup);
describe('choix explicite de fin de transfert',()=>{
 it('affiche les deux échéances et envoie le choix demain',async()=>{
  const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
  etat.charger.mockResolvedValue({etat:'ok',configure:false,canal:'',ecriture:true,transfertPossible:true,moi:'v',numero:null,confirmation:null,releve:'08:00',appels:{personne:{id:'p',nom:'Pierre',court:'Pierre',telephone:'0611111111'},manuel:true,prevu:'Pierre',fin:'2026-12-29 08:00',fins:{prochaine:'2026-12-29 08:00',demain:'2026-12-30 08:00'},membres:[{id:'v',nom:'Victor'}]}});
  render(<QueryClientProvider client={qc}><CarteTransfert/></QueryClientProvider>);
  await screen.findByText('Fin du transfert : 29/12/2026 à 08:00 (heure de Paris)');
  fireEvent.click(screen.getByRole('button',{name:/Changer/}));
  expect(screen.getByText("Jusqu'à la prochaine relève")).toBeVisible();
  fireEvent.click(screen.getByRole('radio',{name:/Jusqu'à la relève de demain/}));
  expect(screen.getByText('30/12/2026 à 08:00 (heure de Paris)')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Prendre les appels moi-même'}));
  await vi.waitFor(()=>expect(etat.transferer).toHaveBeenCalledWith({data:{userId:'v',duree:'demain'}}));
  qc.clear();
 });
});

it("enregistre seulement la relève sans réclamer l’adresse existante", async () => {
  etat.regler.mockClear();
  etat.charger.mockResolvedValue({etat:'ok',configure:true,canal:'',ecriture:true,admin:true,numero:null,confirmation:null,releve:'08:00',connexionRelais:null,appels:null});
  const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={qc}><CarteRelais/></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button',{name:'Modifier le téléphone relais'}));
  fireEvent.change(screen.getByLabelText('Heure de relève (Paris)'),{target:{value:'09:00'}});
  expect(screen.getByRole('button',{name:'Enregistrer'})).toBeEnabled();
  fireEvent.click(screen.getByRole('button',{name:'Enregistrer'}));
  await vi.waitFor(()=>expect(etat.regler).toHaveBeenCalledWith({data:{releve:'09:00'}}));
  qc.clear();
});

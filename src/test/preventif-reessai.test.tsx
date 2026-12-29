import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
const etat=vi.hoisted(()=>({valider:vi.fn()}));
vi.mock('@/lib/store',()=>({useStore:()=>({validerPreventifFerme:etat.valider,equipements:[{id:'r',fermeId:'f',categorie:'Station de traite',nom:'Robot'}]})}));
vi.mock('@/components/pieces-intervention',()=>({SelecteurPieces:()=>null}));
import { MarquerFaitDialog } from '@/components/preventifs-ferme';
import type { Ferme } from '@/lib/traite';
afterEach(cleanup);
describe('réessai Marquer fait',()=>{
 it('garde la fenêtre et rejoue la même saisie même si la ferme actualisée propose le kit suivant',async()=>{
  etat.valider.mockReset().mockRejectedValueOnce(new Error('Le préventif est validé, mais le rapport n’a pas répondu')).mockResolvedValueOnce(undefined);
  const fermer=vi.fn(); const ferme={id:'f',nom:'Ferme',prochainKit:3,dernierKit:2} as Ferme;
  const vue=render(<MarquerFaitDialog ferme={ferme} onOpenChange={fermer}/>);
  fireEvent.click(screen.getByRole('checkbox',{name:'Créer aussi un rapport d’intervention préventive (à saisir dans Codial)'.replace('d’intervention',"d'intervention")}));
  fireEvent.click(screen.getByRole('button',{name:'Valider'}));
  await screen.findByRole('button',{name:'Réessayer'}); expect(fermer).not.toHaveBeenCalled();
  const premiere=etat.valider.mock.calls[0]?.[0];
  vue.rerender(<MarquerFaitDialog ferme={{...ferme,prochainKit:4,dernierKit:3}} onOpenChange={fermer}/>);
  fireEvent.click(screen.getByRole('button',{name:'Réessayer'}));
  await vi.waitFor(()=>expect(fermer).toHaveBeenCalledWith(false));
  expect(etat.valider.mock.calls[1]?.[0]).toEqual(premiere); expect(premiere.kit).toBe(3);
 });
});

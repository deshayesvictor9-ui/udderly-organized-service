import { describe, expect, it } from 'vitest';
import { astreinteDetectee, brouillonEnAttente, estFerie, piecesAEnregistrer, piecesDesCibles, segmentsAstreinte, type Piece } from '@/lib/traite';
import { jourDeGarde, transfertActif, voyantRelais } from '@/lib/relais-regles';
import { rapprocherFermes, type ValeursFerme } from '@/lib/fermes-import-regles';
const vide: ValeursFerme = { nom:'',ville:'',code_client:'',contact:'',telephone:'',telephone_2:'',email:'',adresse:'',code_postal:'',categorie:'' };
describe('corrections critiques terrain', () => {
  it('le 25/12 de 9 h à 18 h 30 compte 9 h 30', () => {
    expect(segmentsAstreinte('2026-12-25', '09:00', '18:30', null).reduce((s, p) => s + p.minutes, 0)).toBe(570);
    expect(astreinteDetectee('2026-12-25','09:00','18:30')).toBe(true);
  });
  it('calcule les onze jours fériés nationaux et les dates mobiles selon l’année', () => {
    for (const date of ['2026-01-01','2026-05-01','2026-05-08','2026-07-14','2026-08-15','2026-11-01','2026-11-11','2026-12-25','2026-04-06','2026-05-14','2026-05-25','2027-03-29','2027-05-06','2027-05-17']) expect(estFerie(date), date).toBe(true);
    expect(estFerie('2026-04-07')).toBe(false);
  });
  it('un rapport 10 h–12 h ne devient pas astreinte quand il est rédigé à 18 h 30', () => {
    expect(astreinteDetectee('2026-12-28','10:00','12:00')).toBe(false);
    expect(astreinteDetectee('2026-12-28',null,null)).toBe(false);
  });
  it('un brouillon seulement ouvert ou conservé vide ne conserve pas de date', () => {
    expect(brouillonEnAttente('robot',{date:'2020-01-01',technicien:'Victor',equipementIds:['robot'],conserve:true})).toBeNull();
    expect(brouillonEnAttente('robot',{date:'2020-01-01',pieces:[{reference:'',designation:'Joint'}]})).not.toBeNull();
  });
  it('une pièce sans référence bloque au lieu de disparaître en base', () => {
    const p: Piece = {reference:'',designation:'Joint',quantite:1,aRecommander:false};
    expect(() => piecesAEnregistrer([p],{robots:[],autre:true,date:'2026-12-28',historique:[]})).toThrow(/référence/);
  });
  it('décocher le robot supprime sa pièce sans doublon sur le robot restant', () => {
    const a: Piece = {reference:'123',designation:'Joint',quantite:1,aRecommander:false,equipementId:'a'};
    expect(piecesDesCibles([a,{...a,equipementId:'b'}],['b'],false)).toEqual([{...a,equipementId:'b'}]);
    expect(piecesDesCibles([a],['b'],false)).toEqual([]);
  });
  it('EARL MARTIN à Fougères ne fusionne jamais GAEC MARTIN à Vitré', () => {
    const fermes = [{id:'a',...vide,nom:'EARL MARTIN',ville:'Fougères',email:'a@x.fr'},{id:'b',...vide,nom:'GAEC MARTIN',ville:'Vitré',email:'b@x.fr'}];
    const ligne = {ligne:2,valeurs:{...vide,nom:'EARL MARTIN',ville:'FOUGERES',email:'nouveau@x.fr'}};
    expect(rapprocherFermes([ligne],fermes).reconnues.map(x=>x.ferme.id)).toEqual(['a']);
    expect(rapprocherFermes([{...ligne,valeurs:{...ligne.valeurs,code_client:'INCONNU'}}],fermes).reconnues.map(x=>x.ferme.id)).toEqual(['a']);
    expect(rapprocherFermes([ligne],[...fermes,{...fermes[0]!,id:'c'}]).inconnues[0]?.raison).toMatch(/ambiguë/);
  });
  it('un relais muet, ancien, ou confirmant un autre numéro reste orange', () => {
    const n = new Date('2026-12-28T18:30:00Z'), c = '2026-12-28T18:25:00Z';
    expect(voyantRelais(true,c,n,'0611111111','0622222222')).toBe('orange');
    expect(voyantRelais(true,null,n,'0622222222','0622222222')).toBe('orange');
    expect(voyantRelais(true,'2026-12-28T15:00:00Z',n,'0622222222','0622222222')).toBe('orange');
    expect(voyantRelais(true,c,n,'+33622222222','0622222222')).toBe('vert');
    expect(voyantRelais(true,'2026-12-28T19:30:00Z',n,'0622222222','0622222222')).toBe('orange');
  });
  it('le transfert reste actif après minuit jusqu’à la relève configurable', () => {
    const transfert = {userId:'a',nom:'Victor',jour:'2026-12-28'};
    expect(transfertActif(transfert,jourDeGarde(new Date('2026-12-29T02:00:00+01:00'),'08:00'))).toEqual(transfert);
    expect(transfertActif(transfert,jourDeGarde(new Date('2026-12-29T08:00:00+01:00'),'08:00'))).toBeNull();
    expect(jourDeGarde(new Date('2026-12-29T12:00:00+01:00'),'17:00')).toBe('2026-12-28');
    expect(jourDeGarde(new Date('2026-06-30T07:59:00+02:00'),'08:00')).toBe('2026-06-29');
  });
});

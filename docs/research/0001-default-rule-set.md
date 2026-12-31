# Research 0001: Default Rule Set values (Portugal)

Dated **2026-12-31**. All sources accessed 2026-12-31. For issue #45. **The Owner approved these values on 2026-12-31** as Rule Set version 1, with the decisions below.

## Summary

| #   | Parameter                    | Proposed default                                                                           | Basis                                            |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| 1   | Operating Cash target        | 1 month of total Expenses                                                                  | Judgement                                        |
| 2   | Starter Reserve              | 1 month of Essential Expenses                                                              | Judgement                                        |
| 3   | Base reserve months          | 6 (minimum 3, cap 12)                                                                      | Base: partly sourced. Minimum and cap: judgement |
| 4a  | Employment type              | permanent 0, public_sector −1, fixed_term +2, self_employed +3, retired 0, not_employed +3 | Judgement                                        |
| 4b  | Dependents                   | +1 each, at most +3                                                                        | Judgement                                        |
| 4c  | Household incomes            | 0: +3; 1: 0; 2 or more: −1                                                                 | Judgement                                        |
| 5   | High-Interest Debt threshold | TAEG above 8.0%                                                                            | Judgement                                        |
| 6   | Concentration Limit          | 10%                                                                                        | Judgement (loose EU fund-rule analogy)           |
| 7   | PPR deduction                | 20%; cap €400 / €350 / €300 (under 35 / 35–50 / over 50)                                   | Sourced                                          |
| 8   | Target Allocation            | equity % = 110 − age, kept within 20–90; bonds the rest                                    | Judgement                                        |
| 9   | Reserve eligibility          | see section 9; deposit guarantee €100,000                                                  | Sourced in part                                  |

### Decisions

1. The base stays at 6 months.
2. The 3–12 limits apply after the Owner's manual adjustment.
3. `not_employed` and no household incomes both add their months.
4. `public_sector` stays at −1.
5. High-Interest Debt is a TAEG strictly above 8.0%.
6. The equity share is 110 − age, kept within 20–90.
7. A term deposit counts only if it can be withdrawn early. Money market funds don't count. A certificates Account counts in full, lock-ins included, and the eligibility notes say so.
8. PPR advice shows the age cap with a warning that the overall IRS limit (CIRS art. 78) may reduce it.
9. A retired Owner's PPR cap is zero.
10. One household income is the reference point (0), and two or more take a month off (−1). The Owner changed this from +1 and 0 on 2026-12-31, before the values first shipped.

## Which Orçamento do Estado applies

- **In force today:** OE 2026, Lei n.º 73-A/2025 of 30 December ([DR](https://diariodarepublica.pt/dr/detalhe/lei/73-a-2025-993270096), seen via search excerpt).
- **From 1 January 2027:** OE 2027. Parliament approved it on 24 November 2026 as Decreto da AR 124/XVII; art. 386 sets entry into force on 1 January 2027 ([decree text](https://app.parlamento.pt/webutils/docs/doc.pdf?path=c445e5b2-5910-4d64-9897-25d116509b2f&fich=63024757-51ad-4792-a3d2-dc85ccfa198b.docx&Inline=true), read). The President promulgated it on 23 December and asked the Constitutional Court to review three rules afterwards: VAT on essential goods and rents, housing capital gains, and RTP bullfighting broadcasts ([Presidency](https://www.presidencia.pt/atualidade/toda-a-atualidade/2026/12/presidente-da-republica-promulga-lei-do-orcamento-do-estado-para-2027-e-requer-a-fiscalizacao-sucessiva-de-normas-ao-tribunal-constitucional/)). None of those affects this note.
- **Publication:** press reports it was published in Diário da República on 31 December 2026 ([Jornal de Negócios](https://www.jornaldenegocios.pt/economia/financas-publicas/orcamento-do-estado/detalhe/orcamento-do-estado-para-2027-ja-foi-publicado-e-entra-em-vigor-esta-sexta-feira), secondary). **The law number is unverified** (secondary pages show both "71/2026" and "71-D/2026"), and I did not compare the published law with the decree.
- **Effect on these parameters** (from the decree):
  - EBF art. 21 (PPR) is **not** amended. The EBF changes are to arts. 19.º-B and 36.º-A, plus a new 59.º-K and some extensions of expiry dates.
  - CIRS art. 78 is **not** amended, but the IRS thresholds its limit formula uses **do change** (arts. 68 and 68-A). See section 7.
  - I found no change to the other parameters.

## 1. Operating Cash target

- **(a) Sources:** none found giving a number.
- **(b) Proposed:** 1 month of total Expenses.
- **(c) Judgement.** Matches the definition in `CONTEXT.md`: one monthly salary cycle.

## 2. Starter Reserve

- **(a) Sources:** none found on a starter slice before debt repayment.
- **(b) Proposed:** 1 month of Essential Expenses.
- **(c) Judgement.** Matches the example in `CONTEXT.md`.

## 3. Base reserve months, minimum and cap

- **(a) Sources:** Todos Contam, _Caderno de Educação Financeira 4_ (pandemic-era, filed 2021-10), advises at least six months of **usual** expenses, or 10% of monthly income, in savings ([PDF](https://www.todoscontam.pt/sites/default/files/2021-10/caderno_de_educacao_financeira_4.pdf); seen only via search excerpt, the site refused the fetch). Its [emergency fund page](https://www.todoscontam.pt/pt-pt/fundo-de-emergencia) names unemployment, divorce and serious illness as reasons (excerpt only; no number seen).
  - Secondary: [Santander Salto](https://www.santander.pt/salto/quanto-dinheiro-fundo-de-emergencia) (16 July 2026): 3–6 months for stable employees without dependents and retirees; 6–9 for couples with children and a mortgage; 9–12 for self-employed or irregular income.
- **(b) Proposed:** base 6; final figure = clamp(base + employment + dependents + incomes + manual, 3, 12).
- **(c)** Base is **partly sourced**: the official figure is over usual expenses, Ballast applies it to Essential Expenses, which gives a smaller amount. Minimum 3 and cap 12 are **judgement**, matching the ends of the secondary range.

## 4. Financial Profile modifiers

- **(a) Sources:** no official per-circumstance months found. Todos Contam notes that unemployment benefit is not automatic and does not cover, among others, the self-employed ([Desemprego](https://www.todoscontam.pt/pt-pt/desemprego), search excerpt). Secondary: the Santander ranges above (it does not address single-income households).
- **(b) Proposed:**

| Circumstance        | Months               |
| ------------------- | -------------------- |
| permanent           | 0                    |
| public_sector       | −1                   |
| fixed_term          | +2                   |
| self_employed       | +3                   |
| retired             | 0                    |
| not_employed        | +3                   |
| each dependent      | +1, total at most +3 |
| 0 household incomes | +3                   |
| 1 household income  | 0                    |
| 2 or more           | −1                   |

- **(c) All judgement.** Only the direction (less stable income and more responsibility mean more months) has secondary support. Example: self-employed, one income, three dependents = 6+3+3+0 = 12.

## 5. High-Interest Debt threshold

- **(a) Sources:** Banco de Portugal maximum TAEG for consumer credit contracts signed 1 January to 31 March 2027, published 9 December 2026:

| Credit type                                                       | Maximum TAEG  |
| ----------------------------------------------------------------- | ------------- |
| Personal: education, health, energy transition, equipment leasing | 8.1%          |
| Personal: other purposes                                          | 15.1%         |
| Car: new / used (loan)                                            | 11.0% / 14.3% |
| Car: new / used (leasing, ALD)                                    | 5.6% / 6.5%   |
| Credit cards, credit lines, overdrafts                            | 18.5%         |

Sources: [BdP communiqué](https://www.bportugal.pt/comunicado/taxas-maximas-aplicaveis-aos-contratos-de-credito-aos-consumidores-no-1o-trimestre-de-9) and [Portal do Cliente Bancário](https://clientebancario.bportugal.pt/en/interest-rates-consumer-credit) (both refused the fetch; seen via search excerpt), with the full table from [Doutor Finanças](https://www.doutorfinancas.pt/financas-pessoais/taxas-de-juro/taxas-maximas-credito-consumo-2027/) (secondary, 14 December 2026). These are legal ceilings, not a definition of expensive debt, and they change quarterly.

- **(b) Proposed:** High-Interest Debt when TAEG is **strictly above 8.0%**.
- **(c) Judgement.** It catches cards, overdrafts and most consumer loans and leaves mortgages and subsidised-purpose credit alone.

## 6. Concentration Limit

- **(a) Sources:** UCITS Directive 2009/65/EC (13 July 2009), art. 52: a fund holds at most 5% per issuer, which a Member State may raise to 10%, with those above 5% capped at 40% together ([EUR-Lex](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32009L0065)). This binds **funds, not individuals**. I found no CMVM or ESMA number for retail investors.
- **(b) Proposed:** 10% of all Investment in any single stock (the code's current value).
- **(c) Judgement**, by analogy only.

## 7. PPR

### Rate, caps and age ([EBF art. 21](https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/Cod_download/Documents/EBF.pdf), consolidated version updated 17 August 2026). All sourced.

| Age on 1 January of the year of the contribution (n.º 9) | Cap  | Contribution that reaches it |
| -------------------------------------------------------- | ---- | ---------------------------- |
| under 35                                                 | €400 | €2,000                       |
| 35 to 50 inclusive                                       | €350 | €1,750                       |
| over 50                                                  | €300 | €1,500                       |

- Deduction is 20% of the amount invested, per unmarried taxpayer or per spouse (n.º 2). The "contribution" column is arithmetic (cap ÷ 20%).
- Contributions made after retirement are not deductible (n.º 10).
- The rule also covers pan-European pension products (n.º 11).

### Overall limit ([CIRS art. 78](https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/Cod_download/Documents/CIRS.pdf), consolidated version updated 4 November 2026). Sourced.

The sum of several deductions, tax benefits such as PPR included (n.º 1 c–h, k, m), is limited per household by taxable income (RC). The PPR deduction shares this room with health, education, housing and others.

|                                                | 2026    | 2027    |
| ---------------------------------------------- | ------- | ------- |
| L = top of 1st bracket (art. 68)               | €8,342  | €8,666  |
| U = solidarity surcharge threshold (art. 68-A) | €80,000 | €89,995 |

- RC ≤ L: no limit.
- L < RC ≤ U: €1,000 + €1,500 × (U − RC) / (U − L). Example, 2027, RC €30,000: about €2,106.
- RC > U: €1,000.
- Joint filing: applied after the art. 69 divisor. Separate filing: limits halved (n.º 14).
- Three or more dependents: limits raised 5% per dependent (n.º 8).
- A deduction cannot create a refund beyond tax paid: only payments on account and withholdings do (n.º 3).

The 2027 L and U come from the decree, not yet checked against the published law.

### Early redemption. Sourced.

- **Permitted cases** (Decreto-Lei 158/2002 art. 4, as restated in [AT ruling 28159](https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/informacoes_vinculativas/beneficios_fiscais/Documents/PIV_28159.pdf), 7 May 2026): old-age retirement; age 60 or over; long-term unemployment, permanent incapacity or serious illness (participant or household); vocational or higher education costs; mortgage instalments on the own permanent home.
- Retirement, age 60, education and mortgage need each contribution to be at least five years old, or five years from the first one with at least 35% paid in the first half of the contract. The other three cases are exempt from the wait if the condition arose after the contribution.
- **Outside the rules** (EBF art. 21): deductions are repaid plus 10% for each year or part year (n.º 4), and the gain is taxed at 21.5%, with possible reductions for long-held plans (n.º 5).
- **Within the rules**, lump-sum redemption: two fifths of the gain taxed at 20%, so 8% effective (n.º 3).
- Temporary special redemption regimes were not checked.

## 8. Target Allocation

- **(a) Sources:** no official formula found. Todos Contam and CMVM material stresses risk profile, horizon and diversification (search excerpts, [example](https://www.todoscontam.pt/sites/default/files/2021-10/caderno_de_educacao_financeira_4.pdf)). Secondary: the "100/110/120 minus age" rules of thumb, e.g. [Kiplinger](https://www.kiplinger.com/investing/100-minus-your-age-rule-easiest-asset-allocation-strategy) (search excerpt).
- **(b) Proposed:** equity % = 110 − age (completed years on the calculation date), clamped to 20–90; bonds = 100 − equity. Cash and crypto are outside the target.
- **(c) Judgement** based on a secondary heuristic.

## 9. Reserve eligibility

| Product                                                               | Counts?                                    | What the source says                                                                                                                                                                                                                                                                                                  | Basis                    |
| --------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Demand and savings deposits                                           | Yes (Operating Cash only above its target) | Deposit guarantee, below                                                                                                                                                                                                                                                                                              | Judgement on eligibility |
| Term deposit, withdrawable early                                      | Yes                                        | Early withdrawal may cost interest, never capital ([Todos Contam](https://www.todoscontam.pt/pt-pt/depositos-prazo), excerpt)                                                                                                                                                                                         | Judgement on eligibility |
| Term deposit, not withdrawable early (including most structured ones) | No, until maturity                         | Money is locked; same source warns against it for unforeseen needs (excerpt)                                                                                                                                                                                                                                          | Sourced                  |
| Certificados de Aforro                                                | Yes, after 3 months per subscription       | Redeemable after 3 months; interest since the last quarterly capitalisation is lost ([gov.pt](https://www.gov.pt/servicos/resgatar-certificados-de-aforro), 19 October 2026; [IGCP](https://www.igcp.pt/pt/perguntas-frequentes/quando-e-de-que-modo-posso-resgatar-os-certificados-de-aforro-e-do-tesouro), undated) | Lock-in sourced          |
| Certificados do Tesouro                                               | Yes, after 1 year per subscription         | Redeemable after 1 year; interest since the last annual payment is lost (IGCP, same page). Série 5 (Resolução do Conselho de Ministros 141-A/2026, 3 July) also 1 year, excerpt only ([DR](https://files.diariodarepublica.pt/1s/2026/07/12703/0000200005.pdf))                                                       | Lock-in sourced          |
| Money market funds                                                    | No (they are Investment)                   | Not guaranteed; principal can fluctuate ([Regulation (EU) 2017/1131](https://eur-lex.europa.eu/eli/reg/2017/1131/2024-12-24/eng), excerpt)                                                                                                                                                                            | Judgement on eligibility |

- **Deposit guarantee:** €100,000 per depositor per credit institution ([Directive 2014/49/EU](https://eur-lex.europa.eu/eli/dir/2014/49/oj/eng), 16 April 2014, arts. 6–7). The Portuguese rule is RGICSF art. 166, applied by the [Fundo de Garantia de Depósitos](https://www.fgd.pt/en/amounts-guaranteed) (excerpt only). Certain temporary high balances are protected above it for a limited period.
- Certificates are government debt, not deposits, so the deposit guarantee does not cover them. This is my inference from what the guarantee covers, not a quoted statement.
- Lock-ins run per subscription, but Ballast holds one balance per Account. Counting a whole certificates Account may overstate the Reserve; this needs a design choice when built.

## Not verified

- OE 2027 law number and the published text.
- Pages marked "excerpt" were not opened: several official sites refused automated fetches. Check them before relying on exact wording.
- Decreto-Lei 158/2002 was read through the AT ruling, not its consolidated text.

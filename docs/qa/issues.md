# M1.8 issue register

| Severity | Surface and reproduction                                                 | Expected result and disposition                                                                                                         |
| -------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| P1       | Admin, save malformed version-1 data containing only products and reload | Recover to an explicit reset screen. Validate all workspace collections before rendering.                                               |
| P1       | Admin, enter Fulfilment role and open an order                           | Fulfilment can pack and dispatch without financial amounts, refund or cancellation actions. Gate those fields and actions by mock role. |
| P2       | Storefront listing or related cards request offscreen images eagerly     | Lazy-load card images; retain eager product detail and hero where relevant.                                                             |
| P2       | Storefront header drawer inherits an 88dvh modal cap                     | Keep the drawer at the viewport height, with internally scrollable content.                                                             |
| P2       | Admin media previews expire on document reload                           | Retained prototype limitation. Metadata and ordering persist. Approved persistent files require M2/M3.                                  |
| P2       | Admin shipping and content cover simplified fixtures and text settings   | Retained prototype limitations. Demo the supported path; provider-specific settings and full content schemas remain future work.        |
| P3       | Original lockup, separate brand engraving and product photography absent | Keep labelled illustrations and accessible brand text until owner supplies masters.                                                     |

Additional P2 findings from final QA: at 390 × 900 on the local Worker, collection index CLS was 0.132 and checkout CLS was 0.167 against a target of 0.1. Reproduce by loading /collections and loading /checkout with a seeded nonempty bag. Profile font settling and checkout hydration under controlled throttling before public release. Dedicated accessibility tooling and broader negative-path admin coverage remain open verification items.

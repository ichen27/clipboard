# Pictures of the app

PNG files taken by the browser tests (`tests/e2e/`) on the local preview. Everyone in them is made up. A picture shows the screen itself, without the bar Slice OS draws around an app.

| File | What it shows | Size |
| --- | --- | --- |
| [builder-desktop.png](builder-desktop.png) | The builder, with a question of each of the nine kinds | 1048 pixels wide |
| [share-desktop.png](share-desktop.png) | The builder of a members' form that is taking answers: its link and QR code in the Share card | 1048 pixels wide |
| [fill-desktop.png](fill-desktop.png) | A member filling in a form that keeps names | 1048 pixels wide |
| [fill-anonymous-phone.png](fill-anonymous-phone.png) | An anonymous form on a phone, with what a person is told before answering | 390 pixels wide |
| [open-form-phone.png](open-form-phone.png) | A form for anyone on a phone, as someone outside Slice sees it | 390 pixels wide |
| [summary-desktop.png](summary-desktop.png) | The answers: the summary of twelve answers | 1048 pixels wide |
| [table-desktop.png](table-desktop.png) | The answers: the table of the same twelve | 1048 pixels wide |

To take them again:

```sh
npm run test:e2e
cp .preview/screens/{builder-desktop,share-desktop,fill-desktop,fill-anonymous-phone,open-form-phone,summary-desktop,table-desktop}.png docs/images/
```

The tests write more pictures than are kept here, at both widths, under `.preview/screens/`.

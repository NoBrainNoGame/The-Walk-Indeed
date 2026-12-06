import "./style.css"

import App from "./core/App.ts"

const app = new App()

await app.setup()

app.switchScene("title")

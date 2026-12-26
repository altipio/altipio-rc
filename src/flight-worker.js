import './older.js'
// The flight model on its own thread. The page sends commands and elapsed time.
import { host } from './remote.js'
const receive = host((message) => self.postMessage(message))
self.onmessage = ({ data }) => receive(data)

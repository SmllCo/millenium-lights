/** The About text. Rendered in the About panel and (hidden) in the page HTML so search engines read the same content. */
export function AboutContent({ onContact }: { onContact?: () => void }) {
  return (
    <>
      <div className="prose">
        <p>For more than three decades, the Backstreet Boys have brought fans together across countries, cultures and generations.</p>
        <p>From the original Millennium era to the Sphere in Las Vegas and the excitement surrounding the Into the Millennium Homecoming tour and Europe 2027, their music continues to connect fans around the world.</p>
        <p>Whether you’ve followed Nick Carter, Brian Littrell, AJ McLean, Howie Dorough and Kevin Richardson since the ’90s, or discovered their music more recently, there’s a place for your light in Millennium Lights.</p>
        <p>Millennium Lights is an interactive world map celebrating the Backstreet Boys and their worldwide fandom, the BSB Army.</p>
        <p>Choose a Millennium-blue or white concert lightstick, share a favorite memory or a message for the Boys, and light up your corner of the world.</p>
        <p>Explore lightsticks from fans around the globe, discover their concert memories and see how far the Backstreet Boys fandom reaches.</p>
        <p>Together, let’s see how bright we can make the world.</p>
        <p className="lead">Five Boys. One World. A Million Lights.</p>
        <p className="lead">Larger than life. Brighter together.</p>
        <p className="fine">Millennium Lights is an independent, unofficial fan project not affiliated with the Backstreet Boys or their management.</p>
      </div>
      <details><summary>Privacy</summary><p>No account is needed. We store your lightstick color, the name or nickname you choose, your country, your optional city and fan-since year, your message and the date. Lights are placed at an approximate position in your city, or somewhere in your country if you don’t add one — never your exact location. City search uses OpenStreetMap. “Use my location” only moves your own map and is never saved. A private removal key stays on your device and is never part of your public link.</p></details>
      <details><summary>Community Guidelines</summary><p>Keep it kind and celebratory. No hate, harassment, personal information, links, advertising or spam. Messages with links or flagged words wait for a moderator. Anyone can report a message from its lightstick.</p></details>
      <div className="crow"><button type="button" className="clink" onClick={onContact}>Contact</button></div>
    </>
  );
}

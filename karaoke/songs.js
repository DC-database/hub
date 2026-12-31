// ============================================================
//  SONG BOOK
//  Each song has a number, a title, an artist and one or more
//  YouTube links. If the first link won't play, the app tries
//  the next one automatically.
//
//  To add a song, copy one block, change the number, title,
//  artist and links, and save this file. Then refresh the page.
//  (You can also add songs from inside the app with "Add song".)
// ============================================================

window.SONGS = [
  {
    number: 1001,
    title: "Bohemian Rhapsody",
    artist: "Queen",
    videos: [
      "https://www.youtube.com/watch?v=VpaJEW3nuxo"
    ]
  },
  {
    number: 1002,
    title: "My Way",
    artist: "Frank Sinatra",
    videos: [
      "https://www.youtube.com/watch?v=n1uJplvI1LE",
      "https://www.youtube.com/watch?v=TFoXx8WmOZE"
    ]
  },
  {
    number: 1003,
    title: "Someone Like You",
    artist: "Adele",
    videos: [
      "https://www.youtube.com/watch?v=9OCGGaKinQE"
    ]
  },
  {
    number: 1004,
    title: "Don't Stop Believin'",
    artist: "Journey",
    videos: [
      "https://www.youtube.com/watch?v=H9jyacXmVTQ",
      "https://www.youtube.com/watch?v=tIVb27Rytdg",
      "https://www.youtube.com/watch?v=a6viJHakAms"
    ]
  },
  {
    number: 1005,
    title: "Perfect",
    artist: "Ed Sheeran",
    videos: [
      "https://www.youtube.com/watch?v=hfUz7u_hlnM",
      "https://www.youtube.com/watch?v=XJFznMip440"
    ]
  },
  {
    number: 1006,
    title: "I Will Always Love You",
    artist: "Whitney Houston",
    videos: [
      "https://www.youtube.com/watch?v=6BXivcr9uvE",
      "https://www.youtube.com/watch?v=maQL32vRkSE"
    ]
  },
  {
    number: 1007,
    title: "Livin' on a Prayer",
    artist: "Bon Jovi",
    videos: [
      "https://www.youtube.com/watch?v=hzScwAhJY7s",
      "https://www.youtube.com/watch?v=b1Zay0OWjX0"
    ]
  },
  {
    number: 1008,
    title: "Dancing Queen",
    artist: "ABBA",
    videos: [
      "https://www.youtube.com/watch?v=ir14kJwqaus",
      "https://www.youtube.com/watch?v=Tiaby1lXiVU"
    ]
  }
];

// ============================================================
//  SCENERY (the moving background behind the lyrics)
//  Each scene has a name and one or more YouTube links. The video
//  plays muted, starting at a random spot, so it's different each
//  time. Add your own scenes the same way.
// ============================================================

window.SCENERY = [
  {
    name: "Beach",
    videos: [
      "https://www.youtube.com/watch?v=HTfTTMz4ROI",
      "https://www.youtube.com/watch?v=R_Kl0flVc_w",
      "https://www.youtube.com/watch?v=kGhtRmUbhoc"
    ]
  },
  {
    name: "Europe",
    videos: [
      "https://www.youtube.com/watch?v=pvzU0g8JXD8",
      "https://www.youtube.com/watch?v=oqdJLdQbSlk",
      "https://www.youtube.com/watch?v=cRLM3FXpDpg"
    ]
  },
  {
    name: "Mediterranean",
    videos: [
      "https://www.youtube.com/watch?v=ticLtwIm4G4",
      "https://www.youtube.com/watch?v=5COjOGf-K0k"
    ]
  },
  {
    name: "Mountains",
    videos: [
      "https://www.youtube.com/watch?v=BTMjD7_evjE",
      "https://www.youtube.com/watch?v=-00PZ3FaHV4"
    ]
  },
  {
    name: "City at night",
    videos: [
      "https://www.youtube.com/watch?v=QnbeVopwue0",
      "https://www.youtube.com/watch?v=gnulCeCkxoM"
    ]
  }
];

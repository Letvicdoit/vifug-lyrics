/**
 * Public-domain hymns and carols the bundled library did not have, from the
 * Open Hymnal Database (github.com/amdartdev/opensongbook): every song here is
 * marked Public Domain there, and its formatting is CC0. Chords are left out.
 *
 * New installs get them with the rest of the library (seed.ts); a library
 * that already exists gets them once, at the first start after the update
 * (lib/bundled-songs.ts), without doubling a song already in it.
 */
export type BundledSong = { title: string; authors: string[]; source: string; tags: string[]; raw: string };

export const openHymnalSongs: BundledSong[] = [
  {
    title: "Be Thou My Vision",
    authors: ["Traditional Irish", "Mary E. Byrne (trans.)", "Eleanor H. Hull (vers.)"],
    source: "The Poem Book of the Gael (1912)",
    tags: ["hymn"],
    raw: `Verse 1
Be Thou my Vision, O Lord of my heart;
Naught be all else to me, save that Thou art;
Thou my best Thought, by day or by night,
Waking or sleeping, Thy presence my light.

Verse 2
Be Thou my Wisdom, and Thou my true Word;
I ever with Thee and Thou with me, Lord;
Thou my great Father, I Thy true son;
Thou in me dwelling, and I with Thee one.

Verse 3
Riches I heed not, nor man's empty praise,
Thou mine Inheritance, now and always:
Thou and Thou only, first in my heart,
High King of Heaven, my Treasure Thou art.

Verse 4
High King of Heaven, my victory won,
May I reach Heaven's joys, O bright Heaven's Sun!
Heart of my own heart, whatever befall,
Still be my Vision, O Ruler of all.`,
  },
  {
    title: "Come, Thou Fount of Every Blessing",
    authors: ["Robert Robinson"],
    source: "A Collection of Hymns Used by the Church of Christ in Angel Alley, Bishopsgate (1759)",
    tags: ["hymn"],
    raw: `Verse 1
Come, Thou Fount of every blessing,
Tune my heart to sing Thy grace;
Streams of mercy, never ceasing,
Call for songs of loudest praise.
Teach me some melodious sonnet,
Sung by flaming tongues above;
Praise the mount! I'm fixed upon it,
Mount of Thy redeeming love.

Verse 2
Here I raise mine Ebenezer;
Hither by Thy help I'm come;
And I hope, by Thy good pleasure,
Safely to arrive at home.
Jesus sought me when a stranger,
Wandering from the fold of God;
He, to rescue me from danger,
Interposed His precious blood.

Verse 3
O to grace how great a debtor
Daily I'm constrained to be!
Let Thy goodness, like a fetter,
Bind my wandering heart to Thee.
Prone to wander, Lord, I feel it,
Prone to leave the God I love;
Here's my heart, O take and seal it,
Seal it for Thy courts above.`,
  },
  {
    title: "Crown Him with Many Crowns",
    authors: ["Matthew Bridges", "Godfrey Thring"],
    source: "Hymns of the Heart (1851)",
    tags: ["hymn"],
    raw: `Verse 1
Crown Him with many crowns,
The Lamb upon His throne;
Hark! how the heavenly anthem drowns
All music but its own!
Awake, my soul, and sing
Of Him who died for thee,
And hail Him as thy matchless King
Through all eternity.

Verse 2
Crown Him the Lord of love!
Behold His hands and side,
Rich wounds, yet visible above,
In beauty glorified.
No angel in the sky
Can fully bear that sight,
But downward bends his burning eye
At mysteries so bright.

Verse 3
Crown Him the Lord of life!
Who triumphed o'er the grave,
Who rose victorious in the strife
For those He came to save;
His glories now we sing
Who died, and rose on high,
Who died eternal life to bring,
And lives that death may die.

Verse 4
Crown Him the Lord of years,
The Potentate of time,
Creator of the rolling spheres,
Ineffably sublime!
All hail, Redeemer, hail!
For Thou hast died for me:
Thy praise shall never, never fail
Throughout eternity.`,
  },
  {
    title: "Silent Night",
    authors: ["Joseph Mohr", "John Freeman Young (trans.)"],
    source: "Sunday School Service and Tune Book (1863)",
    tags: ["hymn", "christmas"],
    raw: `Verse 1
Silent night, holy night!
All is calm, all is bright
Round yon Virgin, Mother and Child,
Holy Infant, so tender and mild,
Sleep in heavenly peace,
Sleep in heavenly peace.

Verse 2
Silent night, holy night!
Shepherds quake at the sight;
Glories stream from heaven afar,
Heavenly hosts sing Alleluia!
Christ the Savior is born!
Christ the Savior is born!

Verse 3
Silent night, holy night!
Son of God, love's pure light
Radiant beams from Thy holy face,
With the dawn of redeeming grace,
Jesus, Lord, at Thy birth,
Jesus, Lord, at Thy birth.`,
  },
  {
    title: "O Come, All Ye Faithful",
    authors: ["John Francis Wade", "Frederick Oakeley (trans.)"],
    source: "Murray's Hymnal (1852)",
    tags: ["hymn", "christmas"],
    raw: `Verse 1
O come, all ye faithful, joyful and triumphant,
O come ye, O come ye to Bethlehem;
Come and behold Him, born the King of angels;

Chorus
O come, let us adore Him,
O come, let us adore Him,
O come, let us adore Him,
Christ the Lord.

Verse 2
Sing, choirs of angels, sing in exultation,
O sing, all ye citizens of heaven above!
Glory to God, all glory in the highest;

Verse 3
Yea, Lord, we greet Thee, born this happy morning,
Jesus, to Thee be all glory given;
Word of the Father, now in flesh appearing;`,
  },
  {
    title: "Hark! The Herald Angels Sing",
    authors: ["Charles Wesley", "George Whitefield"],
    source: "Hymns and Sacred Poems (1739)",
    tags: ["hymn", "christmas"],
    raw: `Verse 1
Hark! the herald angels sing,
"Glory to the newborn King;
Peace on earth, and mercy mild,
God and sinners reconciled!"
Joyful, all ye nations, rise,
Join the triumph of the skies;
With the angelic host proclaim,
"Christ is born in Bethlehem!"
Hark! the herald angels sing,
"Glory to the newborn King!"

Verse 2
Christ, by highest heaven adored;
Christ, the everlasting Lord!
Late in time behold Him come,
Offspring of a virgin's womb.
Veiled in flesh the Godhead see;
Hail the incarnate Deity,
Pleased as man with men to dwell,
Jesus, our Emmanuel!
Hark! the herald angels sing,
"Glory to the newborn King!"

Verse 3
Hail the heaven-born Prince of Peace!
Hail the Sun of Righteousness!
Light and life to all He brings,
Risen with healing in His wings.
Mild He lays His glory by,
Born that man no more may die,
Born to raise the sons of earth,
Born to give them second birth.
Hark! the herald angels sing,
"Glory to the newborn King!"`,
  },
  {
    title: "O Little Town of Bethlehem",
    authors: ["Phillips Brooks"],
    source: "The Church Porch (1874)",
    tags: ["hymn", "christmas"],
    raw: `Verse 1
O little town of Bethlehem,
How still we see thee lie!
Above thy deep and dreamless sleep
The silent stars go by;
Yet in thy dark streets shineth
The everlasting Light;
The hopes and fears of all the years
Are met in thee tonight.

Verse 2
For Christ is born of Mary,
And gathered all above,
While mortals sleep, the angels keep
Their watch of wondering love.
O morning stars, together
Proclaim the holy birth!
And praises sing to God the King,
And peace to men on earth.

Verse 3
How silently, how silently,
The wondrous gift is given!
So God imparts to human hearts
The blessings of His heaven.
No ear may hear His coming,
But in this world of sin,
Where meek souls will receive Him still,
The dear Christ enters in.

Verse 4
O holy Child of Bethlehem,
Descend to us, we pray;
Cast out our sin and enter in,
Be born in us today.
We hear the Christmas angels
The great glad tidings tell;
O come to us, abide with us,
Our Lord Emmanuel!`,
  },
  {
    title: "Angels We Have Heard on High",
    authors: ["Traditional French", "James Chadwick (trans.)"],
    source: "Crown of Jesus Music (1862)",
    tags: ["hymn", "christmas"],
    raw: `Verse 1
Angels we have heard on high,
Sweetly singing o'er the plains,
And the mountains in reply
Echoing their joyous strains.

Chorus
Gloria in excelsis Deo!
Gloria in excelsis Deo!

Verse 2
Shepherds, why this jubilee?
Why your joyous strains prolong?
What the gladsome tidings be
Which inspire your heavenly song?

Verse 3
Come to Bethlehem and see
Him whose birth the angels sing;
Come, adore on bended knee
Christ the Lord, the newborn King.`,
  },
  {
    title: "O God, Our Help in Ages Past",
    authors: ["Isaac Watts"],
    source: "The Psalms of David Imitated in the Language of the New Testament (1719)",
    tags: ["hymn"],
    raw: `Verse 1
O God, our help in ages past,
Our hope for years to come,
Our shelter from the stormy blast,
And our eternal home!

Verse 2
Under the shadow of Thy throne
Thy saints have dwelt secure;
Sufficient is Thine arm alone,
And our defense is sure.

Verse 3
Before the hills in order stood,
Or earth received her frame,
From everlasting Thou art God,
To endless years the same.

Verse 4
A thousand ages in Thy sight
Are like an evening gone;
Short as the watch that ends the night
Before the rising sun.

Verse 5
O God, our help in ages past,
Our hope for years to come,
Be Thou our guard while troubles last,
And our eternal home!`,
  },
  {
    title: "Joyful, Joyful, We Adore Thee",
    authors: ["Henry van Dyke"],
    source: "The Poems of Henry van Dyke (1911)",
    tags: ["hymn"],
    raw: `Verse 1
Joyful, joyful, we adore Thee,
God of glory, Lord of love;
Hearts unfold like flowers before Thee,
Opening to the sun above.
Melt the clouds of sin and sadness;
Drive the dark of doubt away;
Giver of immortal gladness,
Fill us with the light of day!

Verse 2
All Thy works with joy surround Thee,
Earth and heaven reflect Thy rays,
Stars and angels sing around Thee,
Center of unbroken praise.
Field and forest, vale and mountain,
Flowery meadow, flashing sea,
Chanting bird and flowing fountain
Call us to rejoice in Thee.

Verse 3
Thou art giving and forgiving,
Ever blessing, ever blest,
Wellspring of the joy of living,
Ocean depth of happy rest!
Thou our Father, Christ our Brother,
All who live in love are Thine;
Teach us how to love each other,
Lift us to the joy divine.`,
  },
];

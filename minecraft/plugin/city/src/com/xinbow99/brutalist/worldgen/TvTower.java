package com.xinbow99.brutalist.worldgen;

import net.minecraft.util.RandomSource;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;

/**
 * 電視塔：一根從地面一路收束到雲裡的混凝土軸，內部有螺旋梯，沿途掛著幾圈平台。
 *
 * <h2>它跟這個世界其他東西的關係</h2>
 * <p>城裡的量體再高也是**方的**，而且高度都在同一個量級。這座塔是唯一一個**細**的東西，
 * 而且高過所有量體一大截——它不參與天際線，它把天際線變成它的基座。
 *
 * <p>跟 {@link WaterTower} 同一個道理，它也只長在整格空地的正中央（見 {@link Precinct}）：
 * 一座電視塔擠在樓群裡只是一根天線；方圓一百多格什麼都沒有，它才是那張圖。
 * 差別在水塔是**線**做的、看得穿，這座是實心的混凝土——一輕一重，兩種孤獨。
 *
 * <h2>側影分三段，而且是同一條曲線的三段</h2>
 * <ol>
 *   <li><b>裙擺</b>：底下六分之一，半徑沿著一條凸曲線從二十幾格收到軸身。凸的很重要——
 *       線性收分是一個圓錐，讀起來像帳篷；凸曲線是**收得快然後慢下來**，那才是把重量
 *       送進地裡的樣子。裙擺上開一圈拱門，塔於是站在幾隻腳上而不是坐在地上。</li>
 *   <li><b>軸身</b>：一路緩緩變細。這一段佔掉全高的大半，它的工作就是**長**。</li>
 *   <li><b>天線</b>：頂上那截只有一兩格粗的桿。沒有它，塔是被切平的；有了它，
 *       塔才有一個「還在往上」的結尾。</li>
 * </ol>
 *
 * <h2>裡面是空的，而且走得上去</h2>
 * <p>軸身是一層殼，中間一根芯柱，螺旋梯繞著芯柱一路旋到頂。梯級是用**角度**算的
 * （見 {@link #tread}），不是逐格擺——所以不管那一段的半徑是多少，坡度都一樣，
 * 而且梯級永遠貼著殼的內壁。
 */
public final class TvTower {

    /** 混凝土。自己一份：這座塔不屬於任何一塊街廓的調色盤，它是獨立的一件工程。 */
    private static final Masonry.Palette CONCRETE = new Masonry.Palette(
            Masonry.STONE, Masonry.ANDESITE, Masonry.COBBLE, 0.62f, 0.86f, 7, 0x5C21A97B);

    private static final BlockState STEEL = Blocks.SMOOTH_STONE.defaultBlockState();
    private static final BlockState GRATE = Blocks.IRON_BARS.defaultBlockState();

    /** 螺旋梯繞一圈爬升幾格。太小是垂直梯，太大繞半天上不去。 */
    private static final int RISE = 14;

    /** 殼有多厚。 */
    private static final int SHELL = 2;

    /** 芯柱的半徑。中間那根電梯井。 */
    private static final int CORE = 1;

    /**
     * 螺旋梯貼著內壁，寬度就是這麼多格。
     *
     * <p>不能讓梯級鋪滿整個內徑。第一版是這樣寫的，結果在裙擺那一段內徑有十九格，
     * 一階踏面就是一片十九格長的扇形——那不是樓梯，是每隔十四格一層的樓板。
     * 梯只佔外圈幾格，中間留出**梯井**，站在塔底才看得到那根旋上去的螺旋。
     */
    private static final int STAIR = 4;

    /**
     * 一圈平台。
     *
     * @param h        底面的高度
     * @param out      比該處的軸身寬出幾格
     * @param tall     幾格高
     * @param enclosed 封起來的艙（一圈窗）還是開敞的環形走道（一圈護欄）
     */
    private record Deck(int h, int out, int tall, boolean enclosed) {
    }

    private final int height;
    private final int baseR;
    private final int shaftR;
    private final int tipR;
    private final int flareH;
    private final int bodyH;
    private final int legs;
    private final int legH;
    private final Deck[] decks;
    private final int salt;
    /** 整座塔最寬到哪。先算好：{@link #blockAt} 每一格都要用它做早退，不能每次重算。 */
    private final int reach;

    private TvTower(int height, int baseR, int shaftR, int tipR, int flareH, int bodyH,
                    int legs, int legH, Deck[] decks, int salt) {
        this.height = height;
        this.baseR = baseR;
        this.shaftR = shaftR;
        this.tipR = tipR;
        this.flareH = flareH;
        this.bodyH = bodyH;
        this.legs = legs;
        this.legH = legH;
        this.decks = decks;
        this.salt = salt;

        int out = baseR;
        for (Deck d : decks) out = Math.max(out, radiusAt(d.h()) + d.out() + 1);
        this.reach = out + 2;
    }

    /** 擲一座。位置由 {@link Precinct} 決定，它把塔放在整格街廓的正中央。 */
    public static TvTower roll(RandomSource r) {
        // 高過城裡最高的量體（340）不行，世界只有 384 格。訂在兩百上下：
        // 比絕大多數量體高一倍有餘，站在塔腳往上看是看不到頂的
        int height = 190 + r.nextInt(110);
        int baseR = 20 + r.nextInt(9);
        // 軸身不能太細：裡面要塞得下芯柱、螺旋梯、還有殼。半徑九格是下限
        int shaftR = 10 + r.nextInt(3);
        // 裙擺要佔到全高的四分之一。第一版只給了 15%，而拱門又吃掉其中的三分之二，
        // 結果整個裙擺只剩貼著地面那幾格看得見——遠看就是一根等粗的桿子插在土裡
        int flareH = height * (22 + r.nextInt(8)) / 100;
        int bodyH = height * (82 + r.nextInt(6)) / 100;

        int count = 3 + r.nextInt(4);
        Deck[] decks = new Deck[count];
        int lo = flareH + 16;
        int span = Math.max(1, bodyH - 12 - lo);
        for (int i = 0; i < count; i++) {
            // 平均分佈再抖動。純隨機會擠成一堆，而這幾圈平台是**量高度用的刻度**，
            // 擠在一起就量不出東西了
            int h = lo + span * (2 * i + 1) / (2 * count) + r.nextInt(11) - 5;
            boolean enclosed = r.nextInt(100) < 45;
            decks[i] = new Deck(h, 3 + r.nextInt(4),
                    enclosed ? 4 + r.nextInt(4) : 1, enclosed);
        }

        return new TvTower(height, baseR, shaftR, 6, flareH, bodyH,
                6 + r.nextInt(5), flareH * (26 + r.nextInt(12)) / 100,
                decks, r.nextInt());
    }

    /** 塔頂到哪。 */
    public int top() {
        return height;
    }

    /** 塔腳的整地範圍。 */
    public int footing() {
        return baseR + 3;
    }

    /** 連平台帶護欄，整座塔最寬到哪。 */
    public int reach() {
        return reach;
    }

    /**
     * 這一格是什麼，{@code null} ＝ 空氣。
     *
     * @param du 離塔心多遠（東西），{@code dv} 是南北，{@code h} 是離地幾格
     */
    public BlockState blockAt(int du, int dv, int h, int wx, int wy, int wz) {
        if (h < 0 || h > height) return null;
        int d2 = du * du + dv * dv;
        if (d2 > reach * reach) return null;                // 絕大多數的呼叫在這裡就結束

        double d = Math.sqrt(d2);

        BlockState deck = deck(du, dv, h, d, wx, wy, wz);
        if (deck != null) return deck;

        if (h > bodyH) return spike(h, d, wx, wy, wz);

        int r = radiusAt(h);
        if (d > r) return null;

        // 殼。裙擺那一段厚一點——它要承整根塔的重量，薄殼看起來撐不住
        int shell = h < flareH ? SHELL + 1 : SHELL;
        if (d > r - shell) {
            if (open(du, dv, h) || lit(du, dv, h, r)) return null;
            return CONCRETE.at(wx, wy, wz);
        }

        // 裡面：芯柱與螺旋梯
        if (d <= CORE) return CONCRETE.at(wx, wy, wz);
        if (h < 2) return CONCRETE.at(wx, wy, wz);          // 塔底鋪實，梯有個起點
        return tread(du, dv, d, h, r - shell) ? CONCRETE.at(wx, wy, wz) : null;
    }

    /**
     * 塔身在某個高度的半徑。
     *
     * <p>裙擺用 {@code (1-t)^1.5}：**凸的**。線性收分是一個圓錐，讀起來像帳篷；
     * 凸曲線是往下愈張愈快，那才是把重量送進地裡的樣子，也才是這種塔的側影。
     *
     * <p>指數是調過的。一開始用 2.4，曲線在裙擺的前三成就收完了，剩下七成是一根等粗的桿——
     * 而那三成又正好是開拱門的地方，於是整個裙擺在畫面上完全不存在。
     */
    private int radiusAt(int h) {
        if (h <= flareH) {
            double t = h / (double) Math.max(1, flareH);
            return (int) Math.round(shaftR + (baseR - shaftR) * Math.pow(1 - t, 1.5));
        }
        if (h <= bodyH) {
            double t = (h - flareH) / (double) Math.max(1, bodyH - flareH);
            return (int) Math.round(shaftR + (tipR - shaftR) * t);
        }
        return tipR;
    }

    /**
     * 裙擺上的拱門。塔於是**站在幾隻腳上**，不是坐在地上。
     *
     * <p>開口的半角隨高度收成一條圓弧（{@code sqrt(1 - t²)}），所以門是圓拱的，不是方洞。
     * 方洞會讓裙擺讀成一圈柱廊；圓拱才讀得出這是一整片殼被挖開，而不是幾根柱子頂著。
     */
    private boolean open(int du, int dv, int h) {
        if (h >= legH || h == 0) return false;
        double t = h / (double) Math.max(1, legH);
        double half = (Math.PI / legs) * 0.74 * Math.sqrt(1 - t * t);
        double a = Math.atan2(dv, du);
        double step = Math.PI * 2 / legs;
        double f = a / step;
        return Math.abs(f - Math.round(f)) * step < half;
    }

    /**
     * 螺旋梯的踏面。
     *
     * <p>用**角度**算，不是逐格擺：某個方位角上，踏面的高度是那個角度乘以每圈的爬升。
     * 所以不管那一段的半徑是多少，坡度都一樣——半徑大的地方一階的踏面就長一點，
     * 那正是真的螺旋梯。逐格擺的話，塔愈往上愈細，梯就會愈來愈陡到走不上去。
     */
    private boolean tread(int du, int dv, double d, int h, int inner) {
        if (d > inner || d <= Math.min(inner - STAIR, CORE + 1.0)) return false;
        double frac = (Math.atan2(dv, du) + Math.PI) / (Math.PI * 2);
        return Math.floorMod((int) Math.round(h - frac * RISE), RISE) == 0;
    }

    /**
     * 平台。開敞的是一圈板加一圈護欄，封起來的是一圈艙、四周開窗。
     *
     * <p>兩種都要有。全部開敞的話整座塔只是一根插了幾片碟子的桿；
     * 封起來的那幾圈是**有人在裡面**的部分，塔因此不只是結構。
     */
    private BlockState deck(int du, int dv, int h, double d, int wx, int wy, int wz) {
        for (Deck k : decks) {
            int up = h - k.h();
            if (up < 0 || up > k.tall()) continue;
            int r = radiusAt(k.h());
            int out = r + k.out();
            if (d > out) continue;

            // **塔身的內部不歸平台管。** 第一版的樓板是一整片實心圓盤，於是每一圈平台
            // 都把梯井封死一次——螺旋梯到第一個平台就斷了。回 null 讓主路徑去畫殼與梯，
            // 平台只是套在塔身外面的一圈領子
            if (d <= r - SHELL) return null;

            if (up == 0) return CONCRETE.at(wx, wy, wz);                     // 樓板
            if (d <= r) return null;                                         // 殼，交給主路徑
            if (!k.enclosed()) {
                // 護欄立在外緣
                return d > out - 1 ? GRATE : null;
            }
            if (up == k.tall()) return CONCRETE.at(wx, wy, wz);              // 艙頂
            if (d <= out - 1) return null;                                   // 艙內是空的
            // 艙壁：每隔幾格開一道窗。窗是**洞**，跟量體的開窗同一種語言
            if (up <= k.tall() - 2 && window(du, dv, out, 0.55)) return null;
            return CONCRETE.at(wx, wy, wz);
        }
        return null;
    }

    /** 一圈開窗。用角度分，所以不管半徑多少，窗的間距看起來都一樣。 */
    private boolean window(int du, int dv, int out, double frac) {
        int slots = Math.max(8, out * 2 / 3);
        double f = (Math.atan2(dv, du) + Math.PI) / (Math.PI * 2) * slots;
        return f - Math.floor(f) < frac;
    }

    /** 開窗帶每隔幾格一道。 */
    private static final int BAND = 9;

    /**
     * 塔身的殼上要不要開窗。
     *
     * <p>沒有窗的話，螺旋梯裡是**全黑的**——一根兩百多格高、密不透光的管子，
     * 爬進去只有一片黑。開了窗之後，光從外面一道一道打進來，梯轉一圈就掃過一次，
     * 那才是這座塔裡面該有的樣子。
     *
     * <h3>有平台的地方一定開</h3>
     * <p>那不只是為了光：平台是給人站的，梯得**走得出去**。所以每一圈平台的樓板上方
     * 幾格一律開，那幾道窗同時就是通往平台的門。
     *
     * <h3>其餘的地方隨機</h3>
     * <p>每隔 {@link #BAND} 格一條三格高的帶，那一帶開不開由這條帶的編號擲——
     * 所以是**整條帶一起開或一起不開**，不是逐格擲。逐格擲出來是一面篩子，
     * 讀不出「這一層有窗，那一層沒有」。
     *
     * <p>裙擺不開。那一段在承整根塔的重量，而且上面已經有一圈拱門了。
     */
    private boolean lit(int du, int dv, int h, int r) {
        if (h < legH + 2) return false;

        for (Deck k : decks) {
            if (h > k.h() && h < k.h() + Math.max(4, k.tall())) {
                return window(du, dv, r, 0.5);
            }
        }

        if (Math.floorMod(h, BAND) >= 3) return false;
        int band = Math.floorDiv(h, BAND);
        if (Math.floorMod(Masonry.hash(band, 0x2B17, salt), 100) >= 55) return false;
        return window(du, dv, r, 0.42);
    }

    /** 頂上那截天線。細到只剩一兩格，中間套幾圈碟盤。 */
    private BlockState spike(int h, double d, int wx, int wy, int wz) {
        int up = h - bodyH;
        int total = Math.max(1, height - bodyH);
        int r = up * 3 < total ? 2 : 1;
        // 每隔一段套一圈盤，不然這截只是一根等粗的棍子
        if (Math.floorMod(up + salt, 17) < 2 && d <= r + 2) return STEEL;
        return d <= r ? CONCRETE.at(wx, wy, wz) : null;
    }
}

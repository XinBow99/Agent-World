package com.xinbow99.brutalist.worldgen;

import net.minecraft.util.RandomSource;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;

/**
 * 大廳：一張薄殼罩住一大片空的。
 *
 * <h2>它補的是「跨距」</h2>
 * <p>這個世界到目前為止的每一個東西，不是**實心的量體**就是**塔**。沒有一個是薄的、
 * 而且底下是空的。混凝土在二十世紀做過最厲害的事就是這件，而這裡一個都沒有。
 *
 * <h2>重點在裡面，不在剪影</h2>
 * <p>柱廊、挑簷、屋頂那些都是為了**站在中間抬頭**的那一刻服務的。所以：
 *
 * <ul>
 *   <li>柱子很高（四十四到六十七格），因為柱頂就是屋頂的起拱點。</li>
 *   <li>地板往下挖（十一到十七格），淨高是從**挖到底**算起的。</li>
 *   <li>中間**一根柱子都沒有**。這是整件事的全部——長跨結構的意義就是把中間空出來。</li>
 * </ul>
 *
 * <p>碟形屋頂的下凹量因此被壓得很淺（八到十六格）。它的側影是這個世界唯一凹的曲面，
 * 值得留著；但下凹是**從你頭頂上扣掉**的，凹太多就把這座建築存在的理由抵消掉了。
 * 摺板那一種相反，中間往上升，所以它可以升得很誇張。
 *
 * <h2>它坐在地上，不坐在台子上</h2>
 * <p>第一版給了它三四格高的基座。錯的——那讓整座建築讀成「放在一塊托盤上的模型」，
 * 而且方形那一種特別明顯，遠看是一個矩形的台子上擺著一個矩形的盒子。
 *
 * <p>現在地坪就是**當地的地面**。外圈的鋪面還會被土地咬回去（見 {@link #eaten}），
 * 咬到哪裡草就長到哪裡——那個參差的斷口就是這座建築跟周圍的交界，
 * 比一圈筆直的台階自然得多。
 *
 * <h2>三種樣式</h2>
 * <ul>
 *   <li>{@link #DISH}：圓形，碟形懸索頂，中央開天眼。</li>
 *   <li>{@link #FOLD}：圓形，放射狀摺板升到中央的採光塔。</li>
 *   <li>{@link #VAULT}：方形，一排平行的薄筒拱——市場那一種，地板不下沉。</li>
 * </ul>
 */
public final class Hall {

    /** 碟形懸索頂：中央下凹，開天眼。 */
    public static final int DISH = 0;
    /** 摺板錐頂：放射狀的摺升到中央採光塔。 */
    public static final int FOLD = 1;
    /** 桶拱：方形平面，一排平行的薄筒拱。地板不下沉——市場的地是平的。 */
    public static final int VAULT = 2;

    /** 殼有多厚。 */
    private static final int SHELL = 2;

    /**
     * 積水。
     *
     * <p>屋頂破了幾十年，雨一直往裡面下——場心是整座建築的最低點，水只會積在那裡。
     * 而且水面把上面那張殼**照第二次**：站在階梯上看下去，破掉的屋頂在水裡又有一張。
     */
    private static final BlockState WATER = Blocks.WATER.defaultBlockState();

    private final int kind;
    private final int radius;
    private final int span;
    private final int colH;
    private final int beam;
    private final int over;
    private final int roofH;
    private final int bowl;
    /** 積水有多深。水面 ＝ {@code -bowl + pool}，是個絕對高度，所以水面是平的。 */
    private final int pool;
    private final int posts;
    private final int vaults;
    private final int salt;

    private Hall(int kind, int radius, int span, int colH, int beam,
                 int over, int roofH, int bowl, int pool, int posts, int vaults, int salt) {
        this.kind = kind;
        this.radius = radius;
        this.span = span;
        this.colH = colH;
        this.beam = beam;
        this.over = over;
        this.roofH = roofH;
        this.bowl = bowl;
        this.pool = pool;
        this.posts = posts;
        this.vaults = vaults;
        this.salt = salt;
    }

    public static Hall roll(RandomSource r, int width, int depth) {
        int room = Math.min(width, depth);
        int kind = r.nextInt(100) < 34 ? VAULT : (r.nextInt(2) == 0 ? DISH : FOLD);
        int over = 5 + r.nextInt(3);

        if (kind == VAULT) {
            int halfV = Math.clamp(room / 2 - 24, 22, 34);
            int halfU = Math.clamp(Math.max(width, depth) / 2 - 20, 26, 50);
            // 整片地都是水。方形這一種沒有階梯可以走下去，地板又是平的——
            // 與其留一片乾的空地板（那看起來只是還沒鋪完），不如整片淹掉：
            // 一座淹在水裡的市場，水面貼著門檻，那才是它荒廢了幾十年的樣子
            int sink = 3 + r.nextInt(3);
            // 抬頭的高度是牆加上拱的矢高。牆給得比一般的層高誇張得多——
            // 市場的空曠是往上的，不是往旁邊的
            return new Hall(VAULT, halfV, halfU, 32 + r.nextInt(15), 3,
                    over, 0, sink, sink - 1, 0, 2 + r.nextInt(2), r.nextInt());
        }

        // 半徑吃到街廓能給的極限。第一版內縮二十二格、上限四十六，直徑不到一百，
        // 配上五六十格的柱高之後整座是瘦高的——而這種建築的表情是**扁**的，
        // 它應該壓在地上往兩邊攤開，不是站起來
        int radius = Math.clamp(room / 2 - 14, 40, 58);
        // 柱高就是淨高的大宗，但也跟著收一點：撐開的是直徑，不是高度
        int colH = 40 + r.nextInt(19);
        // 碟形是**從頭頂扣掉**的，所以凹得淺；摺板是往上升的，可以放手升
        int roofH = kind == DISH ? 8 + r.nextInt(9) : 18 + r.nextInt(15);
        return new Hall(kind, radius, 0, colH, 4 + r.nextInt(2),
                over, roofH, 12 + r.nextInt(7), 5 + r.nextInt(4),
                24 + r.nextInt(16), 0, r.nextInt());
    }

    /** 要往上掃幾格。 */
    public int top() {
        if (kind == VAULT) return colH + radius / vaults + 4;
        return colH + beam + roofH + 6;
    }

    /** 要往下掃幾格（負的）。場心比周圍的地面低這麼多。 */
    public int bottom() {
        return -bowl - 1;
    }

    /** 鋪面的外緣在哪（含挑簷底下那一圈）。 */
    private int apron() {
        return over + 2;
    }

    /**
     * 這一柱歸這座大廳的鋪面管嗎。
     *
     * <p>外圈那一圈被土地咬掉的地方回 {@code false}：那裡不整地、不鋪面、照樣長草。
     * 這是這座建築跟周圍唯一的交界，而它是參差的。
     */
    public boolean covers(int du, int dv) {
        if (kind == VAULT) {
            if (Math.abs(du) > span + apron() || Math.abs(dv) > radius + apron()) return false;
        } else {
            int reach = radius + apron();
            if (du * du + dv * dv > reach * reach) return false;
        }
        return !eaten(du, dv);
    }

    /**
     * 離鋪面外緣幾格。圓形要用徑向的距離——用外接矩形算的話，四個角會被當成離邊界很遠，
     * 但那四個角根本不在鋪面上。
     */
    private int edge(int du, int dv) {
        if (kind == VAULT) {
            return Math.min(span + apron() - Math.abs(du), radius + apron() - Math.abs(dv));
        }
        return (int) Math.round(radius + apron()
                - Math.sqrt((double) du * du + (double) dv * dv));
    }

    /**
     * 這一柱的鋪面有沒有被土地吃掉。跟廣場同一套（見 {@code Precinct.eaten}）：
     * 兩層尺度的雜訊決定吃進來多深，所以斷口是一片一片的舌狀，不是一圈等寬的環。
     *
     * <p>只吃**挑簷以外**那一圈。再往裡就會把柱子整根刪掉，而一根憑空不見的柱子
     * 讀起來是 bug，不是廢墟——柱子的破損交給 {@link #worn}。
     */
    private boolean eaten(int du, int dv) {
        int bite = apron();
        int e = edge(du, dv);
        if (e >= bite) return false;
        float broad = Masonry.grain(du, 0, dv, 31, 31, salt ^ 0x51E3);
        float fine = Masonry.grain(du, 0, dv, 11, 11, salt ^ 0x77B9);
        float n = broad * 0.72f + fine * 0.28f;
        float reach = Math.clamp((n - 0.34f) * 2.4f, 0f, 1f);
        return e < reach * bite;
    }

    /**
     * 這一柱的地面高度，相對街廓基準面。
     *
     * <p>場心往下挖，這件事交給地形本身做（跟車站的軌道溝同一個接口）——高度圖、
     * 地表材質、基座全部自動跟著走，不必事後挖空氣。**沒有基座**：鋪面就在地面上。
     *
     * <p>階梯的立面不必另外畫：外圈那一格的**頂面**已經是混凝土了，它的側面就是立面。
     */
    public int levelAt(int du, int dv) {
        if (!covers(du, dv)) return 0;
        if (kind == VAULT) {
            // 牆裡面是一個淺盆，盛得住水；牆本身跟外圈的鋪面還是踩在地面上
            return Math.abs(du) <= span - 1 && Math.abs(dv) <= radius - 1 ? -bowl : 0;
        }
        double d = Math.sqrt((double) du * du + (double) dv * dv);
        int rim = radius - 4;
        if (d > rim) return 0;
        int arena = Math.max(8, rim / 2);
        if (d <= arena) return -bowl;                        // 場心是平的
        // 階數按比例攤在鋪面與場心之間。第一版用固定的踏面深度，結果階梯還沒下到底
        // 就已經收到圓心了——場心變成一個點，整個碗是一支漏斗
        double f = (rim - d) / (double) Math.max(1, rim - arena);
        return -Math.min(bowl, (int) Math.ceil(f * bowl));
    }

    /**
     * 這一格是什麼，{@code null} ＝ 空氣（或者交還給地形）。
     *
     * @param h 相對街廓基準面的高度
     */
    public BlockState blockAt(int du, int dv, int h, Plot plot, int wx, int wy, int wz) {
        if (!covers(du, dv)) return null;
        int floor = levelAt(du, dv);
        if (h < floor) return null;
        // 地坪、座席、場心。風化會啃掉一部分，露出底下的生土——這是這座建築
        // 最貼近地面、也最先被地面收回去的部分，所以它啃得比別的地方兇
        if (h == floor) return worn(plot, wx, wy, wz, 0);
        // 積水。水面是**絕對高度**，所以它是平的，而且會自己爬上最低那幾階——
        // 跟著地形起伏的話那不是水，是一層藍色的漆
        if (h <= -bowl + pool) return WATER;

        if (kind == VAULT) {
            return h <= colH ? colonnade(du, dv, h, plot, wx, wy, wz)
                    : vault(du, dv, h, colH, plot, wx, wy, wz);
        }

        // **先看半徑，再看高度。** 這裡錯過兩次，都是同一個原因：碟形的屋面是往下凹的，
        // 凹到柱頂以下去了。用高度分派的話，那些高度早就被柱廊跟環梁認領走，
        // 屋頂那段程式永遠不會被問到——蓋出來只有一圈柱子跟一圈梁，中間開天窗。
        //
        // 改成先問「這一柱在平面上屬於誰」：柱環歸柱廊、環帶歸環梁、其餘一律問屋頂，
        // 由屋頂自己算它在這個半徑上該在哪個高度。
        double d = Math.sqrt((double) du * du + (double) dv * dv);
        if (h <= colH && Math.abs(d - radius) <= 2.0) {
            return colonnade(du, dv, h, plot, wx, wy, wz);
        }
        if (h > colH && h <= colH + beam) {
            BlockState ring = beam(du, dv, plot, wx, wy, wz);
            if (ring != null) return ring;
        }
        return roof(du, dv, h, colH + beam, plot, wx, wy, wz);
    }

    /**
     * 風化。跟量體與高架同一套語言：雜訊超過門檻就不見了，門檻邊緣那一圈還沒垮
     * 但已經碎成塊石。
     *
     * <p>{@code depth} 是離表面幾格，門檻隨它往上加，所以破口是從表面往裡收的凹坑。
     * 薄的東西（屋殼、鋪面）給零，厚的東西（柱、梁）給一——薄的本來就該先垮。
     */
    private BlockState worn(Plot plot, int wx, int wy, int wz, int depth) {
        float decay = Masonry.grain(wx, wy, wz, 14, 14, salt ^ 0x3B91);
        if (decay >= 0.78f + depth * 0.06f) return null;
        if (decay >= 0.72f) return Masonry.COBBLE;
        return plot.skin(wx, wy, wz);
    }

    /**
     * 柱廊：一圈深柱，柱與柱之間是通的。
     *
     * <p>柱間留空不只是為了光——那一圈**深的陰影**是遠看時唯一能判斷這座建築有多大的東西。
     * 實牆的話它就只是一個罐頭。
     */
    private BlockState colonnade(int du, int dv, int h, Plot plot, int wx, int wy, int wz) {
        if (kind == VAULT) {
            int au = Math.abs(du);
            int av = Math.abs(dv);
            if (au > span || av > radius) return null;
            if (au < span - 1 && av < radius - 1) return null;      // 裡面是空的
            // 每隔一段一根壁柱，柱間開高窗
            int along = au >= span - 1 ? dv : du;
            if (Math.floorMod(along, 9) >= 4 && h > 3 && h < colH - 3) return null;
            return worn(plot, wx, wy, wz, 1);
        }

        double d = Math.sqrt((double) du * du + (double) dv * dv);
        if (Math.abs(d - radius) > 2.0) return null;
        double a = Math.atan2(dv, du);
        // 四個方位開口當入口。沒有它，這一圈柱廊是密的，走不進去
        double axis = Math.abs(Math.IEEEremainder(a, Math.PI / 2));
        if (axis < 0.11) return null;
        double f = (a + Math.PI) / (Math.PI * 2) * posts;
        return f - Math.floor(f) < 0.45 ? worn(plot, wx, wy, wz, 1) : null;
    }

    /**
     * 挑出的環梁。齊平的話整座讀成一個罐頭，挑出去才有那一道環形陰影。
     *
     * <p>**是一圈，不是一片。** 第一版寫成 {@code d <= radius + over} 的實心圓盤，
     * 於是它變成一塊蓋在柱頂上的混凝土板，把整座大廳封死——站在裡面抬頭看到的是
     * 一片平天花板，上面那張薄殼從裡面根本看不到。而那張殼是這座建築存在的唯一理由。
     */
    private BlockState beam(int du, int dv, Plot plot, int wx, int wy, int wz) {
        int reach = radius + over;
        int d2 = du * du + dv * dv;
        int inner = radius - 2;
        if (d2 > reach * reach || d2 < inner * inner) return null;
        return worn(plot, wx, wy, wz, 1);
    }

    /**
     * 屋頂。碟形往下凹、摺板往上升，兩種都只有兩格厚。
     *
     * <p>會整個扇形整個扇形地塌掉——雜訊只吃**方位角**，所以缺的是一塊完整的楔形，
     * 不是一堆隨機的洞。薄殼塌了一角比整片完好好看得多，而且那個缺口是光唯一進得來的地方。
     *
     * <p>整片塌陷之外還有逐格的風化（{@link #worn}，深度給零），所以塌口的邊緣是碎的，
     * 不是一條乾淨的切線。
     */
    private BlockState roof(int du, int dv, int h, int base, Plot plot, int wx, int wy, int wz) {
        int rim = radius + over;
        double d = Math.sqrt((double) du * du + (double) dv * dv);
        if (d > rim) return null;
        double a = Math.atan2(dv, du);
        double t = d / rim;

        if (kind == DISH) {
            if (d < 6) return null;                                  // 天眼
            int y = base - (int) Math.round(roofH * (1 - t * t));
            if (h > y || h <= y - SHELL) return null;
            return broken(a) ? null : worn(plot, wx, wy, wz, 0);
        }

        // 摺板：放射狀的稜線，愈往中心愈高。摺的幅度往邊緣收掉，不然環梁上會是鋸齒
        double f = (a + Math.PI) / (Math.PI * 2) * Math.max(6, posts / 3);
        double tri = Math.abs(f - Math.floor(f) - 0.5) * 4 - 1;
        int y = base + (int) Math.round(roofH * (1 - t) + 3.5 * (1 - t) * tri);
        if (d < 7) {
            // 中央的採光塔：一圈短牆頂著一片蓋，牆上開窗
            int lamp = base + roofH + 6;
            if (h > lamp) return null;
            if (h == lamp) return worn(plot, wx, wy, wz, 0);
            if (d < 5) return null;
            return Math.floorMod(Masonry.hash(du, dv, salt), 3) == 0
                    ? null : worn(plot, wx, wy, wz, 0);
        }
        if (h > y || h <= y - SHELL) return null;
        return broken(a) ? null : worn(plot, wx, wy, wz, 0);
    }

    /** 這個方位的屋頂塌了沒。只吃方位角，所以塌的是一整片楔形。 */
    private boolean broken(double a) {
        int sector = (int) Math.round((a + Math.PI) * 6);
        return Masonry.grain(sector, 0, 0, 5, 5, salt ^ 0x71C3) > 0.70f;
    }

    /**
     * 一排平行的薄筒拱。
     *
     * <p>市場的地是平的，所以這一種沒有下沉的場心——它的抬頭是靠拱本身。
     * 兩端不封：從外面看得到拱的斷面，那一排半圓就是這種建築的正面。
     */
    private BlockState vault(int du, int dv, int h, int base,
                             Plot plot, int wx, int wy, int wz) {
        if (Math.abs(du) > span || Math.abs(dv) > radius) return null;
        int vr = radius / vaults;
        int i = Math.clamp(Math.floorDiv(dv + radius, vr * 2), 0, vaults - 1);
        int cv = -radius + vr + i * vr * 2;
        double rr = Math.sqrt((double) (dv - cv) * (dv - cv)
                + (double) (h - base) * (h - base));
        if (Math.abs(rr - vr) > 1.2) return null;
        // 沿著拱的方向整段整段塌
        if (Masonry.grain(du, 0, 0, 19, 19, salt ^ 0x4D2A) > 0.74f) return null;
        return worn(plot, wx, wy, wz, 0);
    }
}

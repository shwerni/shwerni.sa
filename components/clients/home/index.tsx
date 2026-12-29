// React & Next
import { Suspense } from "react";

// components
import Hero from "@/components/clients/home/hero";
import Join from "@/components/clients/home/join";
import Steps from "@/components/clients/home/steps";
import Services from "@/components/clients/home/services";
import Benefits from "@/components/clients/home/benefits";
import Reviews from "@/components/clients/home/reviews/reviews";
import InstantList from "@/components/clients/home/instant/instant-list";
import Statistics from "@/components/clients/home/statistics/statistics";
import Consultants from "@/components/clients/home/consultant/consultants";
import { OrderNotification } from "./notification/notification-lazy";
import Podcast from "./youtube/youtube";
// import Coupons from "@/components/clients/home/coupons/coupons";
import HomeCards from "@/components/clients/home/home-cards";
import Categories from "./categories";
import { AiAgentPromo } from "@/components/clients/home/ai-agent/ai-agent-promo";
import { AgentIntroLoader } from "@/components/clients/home/ai-agent/agent-intro-loader";
import { TamaninaHomeSection } from "@/components/clients/initiative/tamanina/home-section";

// constants
import { AI_AGENT_PUBLIC } from "@/constants/ai-agent/launch";

const Home = async () => {
  return (
    <>
      {/* order notification */}
      <OrderNotification />
      {/* hero */}
      <Hero />
      {/* the one-day initiative «طمأنينة» (temporary): renders only while it is open */}
      <TamaninaHomeSection />
      {/* categories */}
      <Categories />
      {/* instant list */}
      <InstantList />
      {/* home cards */}
      <HomeCards />
      {/* the ai assistant (after the launch) */}
      {AI_AGENT_PUBLIC && <AiAgentPromo />}
      {/* its first-visits promo card: fixed, after a delay, nothing on the first paint (off before
          the launch; ?promo_debug=1 says so) */}
      <AgentIntroLoader enabled={AI_AGENT_PUBLIC} />
      {/* consultant */}
      <Consultants />
      {/* services */}
      <Services />
      {/* programs */}
      {/* <Programs /> */}
      {/* coupons */}
      {/* <Coupons /> */}
      {/* statistics */}
      <Statistics />
      {/* reviews */}
      <Reviews />
      {/* steps to use */}
      {/* <Steps /> */}
      {/* benefits */}
      <Benefits />
      {/* youtube */}
      <Podcast />
      {/* join us: shown to logged-out visitors only, so it reads the session in its own
          suspense boundary and stays out of the prerendered shell */}
      <Suspense fallback={null}>
        <Join />
      </Suspense>
    </>
  );
};

export default Home;

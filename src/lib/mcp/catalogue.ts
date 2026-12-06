/**
 * The MCP tools as people read about them on /ai-connect.
 *
 * Kept apart from ./server.ts so the page does not pull the MCP SDK into the
 * browser bundle. src/test/mcpPublicData.test.ts asserts these names are
 * exactly the tools the server registers, so the page cannot advertise a tool
 * that does not exist or forget one that does.
 */

export const MCP_ENDPOINT = 'https://www.nowopenafrica.com/mcp';

/** The date phase 1 went live. A fact, not a moving claim. */
export const MCP_LIVE_SINCE = '6 December 2026';

export interface CatalogueTool {
  name: string;
  area: 'Business' | 'Media' | 'Advertise';
  summary: string;
  example: string;
}

export const MCP_TOOLS: readonly CatalogueTool[] = [
  {
    name: 'search_businesses',
    area: 'Business',
    summary: 'Search listings by name or keyword, category and location. Listings claimed by their owners come first.',
    example: 'Find restaurants in Lekki and tell me which are open now.',
  },
  {
    name: 'get_business_profile',
    area: 'Business',
    summary: 'One business in full: description, address, opening hours, phone, WhatsApp, website, and where the information came from.',
    example: 'What are the opening hours and phone number for this business?',
  },
  {
    name: 'get_business_categories',
    area: 'Business',
    summary: 'The categories NowOpen Africa uses, in groups.',
    example: 'What kinds of businesses can I search for?',
  },
  {
    name: 'search_creative_services',
    area: 'Media',
    summary: 'Photographers, video and film production, design, printing, digital marketing, PR and event planners.',
    example: 'Find a wedding photographer in Lagos.',
  },
  {
    name: 'search_advertising_placements',
    area: 'Advertise',
    summary: 'Billboards, digital screens and other placements by keyword, city and medium, with an indicative daily price and availability status.',
    example: 'Show billboards in Lagos and what they cost per day.',
  },
  {
    name: 'get_advertising_placement',
    area: 'Advertise',
    summary: 'One placement in full, with the page to enquire about it or book it.',
    example: 'Tell me more about this billboard on the Lagos-Ibadan Expressway.',
  },
  {
    name: 'prepare_business_enquiry',
    area: 'Business',
    summary: 'Drafts a message to a business and gives you a link to its message form, filled in. You check it and press Send.',
    example: 'Ask this bakery if they can do 50 cupcakes for Saturday.',
  },
  {
    name: 'start_claim',
    area: 'Business',
    summary: 'For owners: a link that opens the claim form on your listing. NowOpen reviews every claim.',
    example: 'This is my salon. How do I take control of the listing?',
  },
  {
    name: 'start_listing',
    area: 'Business',
    summary: 'For owners not listed yet: a link to the free Add your business form with the basics filled in, after checking for an existing listing.',
    example: 'Add my restaurant, Mama Put Kitchen in Ibadan, to NowOpen.',
  },
  {
    name: 'prepare_placement_enquiry',
    area: 'Advertise',
    summary: 'Drafts an enquiry about a placement and gives you a link to its enquiry form, filled in. Nothing is booked or paid.',
    example: 'Ask the owner of this billboard if it is free for four weeks from March.',
  },
];
